import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = 3000;
const DATA_DIR = path.join(__dirname, '.data');
const STORE_FILE = path.join(DATA_DIR, 'oasis-store.json');

interface MemberPresence {
  userId: string;
  name: string;
  major: string;
  avatarColor: string;
  lastSeen: number;
  typingUntil: number;
  focusStatus: string;
  focusRemainingSec: number | null;
  focusActive: boolean;
}

interface ReplyPreview {
  id: string;
  senderName: string;
  text: string;
}

interface ChatMessage {
  id: string;
  clientId?: string;
  room: string;
  senderId: string;
  senderName: string;
  senderColor: string;
  text: string;
  createdAt: number;
  replyTo?: ReplyPreview | null;
  reactions: Record<string, string[]>;
  readBy: string[];
}

interface NudgeEvent {
  id: string;
  room: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  createdAt: number;
}

interface JoinRequest {
  id: string;
  userId: string;
  name: string;
  major: string;
  avatarColor: string;
  message?: string;
  createdAt: number;
}

type RoomAccessStatus = 'approved' | 'required' | 'pending' | 'rejected';

interface RoomState {
  members: Record<string, MemberPresence>;
  messages: ChatMessage[];
  nudges: NudgeEvent[];
  approvedIds: string[];
  joinRequests: JoinRequest[];
  rejectedUsers: Record<string, number>;
  version: number;
}

interface TreeholeReply {
  id: string;
  authorName: string;
  text: string;
  verseRef?: string;
  createdAt: number;
}

interface TreeholePost {
  id: string;
  authorId: string;
  mood: string;
  text: string;
  createdAt: number;
  replies: TreeholeReply[];
}

interface StoreData {
  rooms: Record<string, RoomState>;
  treehole: TreeholePost[];
}

const MAX_MESSAGES_PER_ROOM = 200;
const MAX_NUDGES_PER_ROOM = 40;
const MAX_JOIN_REQUESTS = 30;
const MAX_TREEHOLE_POSTS = 150;
const ONLINE_WINDOW_MS = 22_000;
const RECENT_WINDOW_MS = 10 * 60_000;
const REQUEST_TTL_MS = 10 * 60_000;
const REJECT_TTL_MS = 2 * 60_000;

function sanitizeText(input: unknown, maxLen: number): string {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function sanitizeRoom(input: unknown): string {
  const raw = typeof input === 'string' ? input.trim().toLowerCase() : 'lobby';
  if (raw === 'lobby' || raw === '') return 'lobby';
  const cleaned = raw.replace(/[^a-z0-9_-]/g, '').slice(0, 16);
  return cleaned || 'lobby';
}

function loadStore(): StoreData {
  try {
    if (fs.existsSync(STORE_FILE)) {
      const raw = fs.readFileSync(STORE_FILE, 'utf-8');
      const parsed = JSON.parse(raw) as StoreData;
      return {
        rooms: parsed.rooms && typeof parsed.rooms === 'object' ? parsed.rooms : {},
        treehole: Array.isArray(parsed.treehole) ? parsed.treehole : [],
      };
    }
  } catch {
    // Fallback to clean empty state (no fake users, no fake messages)
  }
  return { rooms: {}, treehole: [] };
}

let store: StoreData = loadStore();
let saveTimer: ReturnType<typeof setTimeout> | null = null;

function scheduleSave() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    try {
      if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
      }
      fs.writeFileSync(STORE_FILE, JSON.stringify(store), 'utf-8');
    } catch {
      // Ignore write errors in ephemeral sandboxes
    }
  }, 400);
}

function getRoom(roomId: string): RoomState {
  if (!store.rooms[roomId]) {
    store.rooms[roomId] = {
      members: {},
      messages: [],
      nudges: [],
      approvedIds: [],
      joinRequests: [],
      rejectedUsers: {},
      version: 1,
    };
  } else {
    const r = store.rooms[roomId];
    if (!Array.isArray(r.approvedIds)) r.approvedIds = Object.keys(r.members || {});
    if (!Array.isArray(r.joinRequests)) r.joinRequests = [];
    if (!r.rejectedUsers || typeof r.rejectedUsers !== 'object') r.rejectedUsers = {};
  }
  return store.rooms[roomId];
}

function pruneRoom(room: RoomState, now: number) {
  for (const [uid, member] of Object.entries(room.members)) {
    if (now - member.lastSeen > RECENT_WINDOW_MS) {
      delete room.members[uid];
    }
  }
  if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
    room.messages = room.messages.slice(-MAX_MESSAGES_PER_ROOM);
  }
  room.nudges = room.nudges.filter((n) => now - n.createdAt < 60_000).slice(-MAX_NUDGES_PER_ROOM);
  room.joinRequests = room.joinRequests
    .filter((req) => now - req.createdAt < REQUEST_TTL_MS)
    .slice(-MAX_JOIN_REQUESTS);
  for (const [uid, ts] of Object.entries(room.rejectedUsers)) {
    if (now - ts > REJECT_TTL_MS) {
      delete room.rejectedUsers[uid];
    }
  }
}

function countOtherOnlineMembers(room: RoomState, now: number, excludeUserId?: string): number {
  let count = 0;
  for (const m of Object.values(room.members)) {
    if (excludeUserId && m.userId === excludeUserId) continue;
    if (now - m.lastSeen <= ONLINE_WINDOW_MS) count += 1;
  }
  return count;
}

function isUserApproved(roomId: string, room: RoomState, userId?: string): boolean {
  if (roomId === 'lobby') return true;
  if (!userId) return false;
  return room.approvedIds.includes(userId);
}

function getAccessStatus(
  roomId: string,
  room: RoomState,
  now: number,
  viewerId?: string
): RoomAccessStatus {
  if (roomId === 'lobby') return 'approved';
  if (!viewerId) return 'required';
  if (room.approvedIds.includes(viewerId)) return 'approved';
  if (countOtherOnlineMembers(room, now, viewerId) === 0) return 'approved';
  if (room.joinRequests.some((r) => r.userId === viewerId)) return 'pending';
  if (room.rejectedUsers[viewerId] && now - room.rejectedUsers[viewerId] <= REJECT_TTL_MS) {
    return 'rejected';
  }
  return 'required';
}

function serializeRoomPayload(roomId: string, viewerId?: string) {
  const now = Date.now();
  const room = getRoom(roomId);
  pruneRoom(room, now);

  const members = Object.values(room.members)
    .map((m) => ({
      ...m,
      isOnline: now - m.lastSeen <= ONLINE_WINDOW_MS,
      isTyping: m.typingUntil > now && now - m.lastSeen <= ONLINE_WINDOW_MS,
    }))
    .sort((a, b) => {
      if (a.isOnline !== b.isOnline) return a.isOnline ? -1 : 1;
      return b.lastSeen - a.lastSeen;
    });

  const onlineCount = members.filter((m) => m.isOnline).length;
  const accessStatus = getAccessStatus(roomId, room, now, viewerId);

  if (accessStatus !== 'approved') {
    return {
      room: roomId,
      serverTime: now,
      version: room.version,
      onlineCount,
      accessStatus,
      members: [],
      messages: [],
      nudges: [],
      joinRequests: [],
    };
  }

  const nudgesForViewer = viewerId
    ? room.nudges.filter((n) => n.toId === viewerId && now - n.createdAt < 30_000)
    : [];

  return {
    room: roomId,
    serverTime: now,
    version: room.version,
    onlineCount,
    accessStatus: 'approved' as RoomAccessStatus,
    members,
    messages: room.messages,
    nudges: nudgesForViewer,
    joinRequests: roomId === 'lobby' ? [] : room.joinRequests,
  };
}

// SSE subscriber registry per room
interface SseClient {
  res: express.Response;
  userId: string;
}

const roomSubscribers = new Map<string, Set<SseClient>>();

function broadcastRoom(roomId: string) {
  const clients = roomSubscribers.get(roomId);
  if (!clients || clients.size === 0) return;
  for (const client of clients) {
    try {
      const payload = serializeRoomPayload(roomId, client.userId);
      client.res.write(`event: sync\ndata: ${JSON.stringify(payload)}\n\n`);
    } catch {
      clients.delete(client);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '256kb' }));

  // GET /api/sync — supports both SSE streaming (?stream=1) and fast incremental polling
  app.get('/api/sync', (req, res) => {
    const type = typeof req.query.type === 'string' ? req.query.type : 'room';
    const userId = sanitizeText(req.query.userId, 64);

    if (type === 'treehole') {
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        serverTime: Date.now(),
        posts: store.treehole,
      });
      return;
    }

    const roomId = sanitizeRoom(req.query.room);
    const isStream = req.query.stream === '1';

    if (isStream) {
      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const client: SseClient = { res, userId };
      if (!roomSubscribers.has(roomId)) {
        roomSubscribers.set(roomId, new Set());
      }
      roomSubscribers.get(roomId)!.add(client);

      // Push initial snapshot immediately
      const initial = serializeRoomPayload(roomId, userId);
      res.write(`event: sync\ndata: ${JSON.stringify(initial)}\n\n`);

      // Keepalive comment every 15s
      const keepAlive = setInterval(() => {
        try {
          res.write(`: ping ${Date.now()}\n\n`);
        } catch {
          clearInterval(keepAlive);
        }
      }, 15_000);

      req.on('close', () => {
        clearInterval(keepAlive);
        const set = roomSubscribers.get(roomId);
        if (set) {
          set.delete(client);
          if (set.size === 0) roomSubscribers.delete(roomId);
        }
      });
      return;
    }

    // Standard short-polling GET (auto-marks unread messages as read only for approved viewers)
    const room = getRoom(roomId);
    let readChanged = false;
    if (userId && isUserApproved(roomId, room, userId)) {
      for (const msg of room.messages) {
        if (msg.senderId !== userId && !msg.readBy.includes(userId)) {
          msg.readBy.push(userId);
          readChanged = true;
        }
      }
      if (readChanged) {
        room.version += 1;
        scheduleSave();
        broadcastRoom(roomId);
      }
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json(serializeRoomPayload(roomId, userId));
  });

  // POST /api/sync — handles all real-time room & treehole mutations
  app.post('/api/sync', (req, res) => {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const action = sanitizeText(body.action, 32);
    const now = Date.now();

    if (action === 'heartbeat') {
      const roomId = sanitizeRoom(body.room);
      const userId = sanitizeText(body.userId, 64);
      if (!userId) {
        res.status(400).json({ error: 'Missing userId' });
        return;
      }
      const room = getRoom(roomId);
      pruneRoom(room, now);

      if (roomId !== 'lobby' && !room.approvedIds.includes(userId)) {
        const othersOnline = countOtherOnlineMembers(room, now, userId);
        if (othersOnline === 0) {
          // Empty room: enter directly and reset stale approvals/requests
          room.approvedIds = [userId];
          room.joinRequests = [];
          room.rejectedUsers = {};
        } else {
          // Occupied private room: require approval before joining presence
          res.json(serializeRoomPayload(roomId, userId));
          return;
        }
      }

      const prev = room.members[userId];
      const typing = Boolean(body.typing);
      const name = sanitizeText(body.name, 28) || prev?.name || '探索者';
      const major = sanitizeText(body.major, 36) || '';
      const avatarColor = sanitizeText(body.avatarColor, 20) || prev?.avatarColor || '#D4A373';
      const focusStatus = sanitizeText(body.focusStatus, 40) || '自习中';
      const focusActive = Boolean(body.focusActive);
      const focusRemainingSec =
        typeof body.focusRemainingSec === 'number' && Number.isFinite(body.focusRemainingSec)
          ? Math.max(0, Math.floor(body.focusRemainingSec))
          : null;

      room.members[userId] = {
        userId,
        name,
        major,
        avatarColor,
        lastSeen: now,
        typingUntil: typing ? now + 3800 : 0,
        focusStatus,
        focusRemainingSec,
        focusActive,
      };
      room.version += 1;
      scheduleSave();
      broadcastRoom(roomId);
      res.json(serializeRoomPayload(roomId, userId));
      return;
    }

    if (action === 'requestJoin') {
      const roomId = sanitizeRoom(body.room);
      const userId = sanitizeText(body.userId, 64);
      if (!userId) {
        res.status(400).json({ error: 'Missing userId' });
        return;
      }
      const room = getRoom(roomId);
      pruneRoom(room, now);
      const name = sanitizeText(body.name, 28) || '探索者';
      const major = sanitizeText(body.major, 36) || '';
      const avatarColor = sanitizeText(body.avatarColor, 20) || '#D4A373';
      const message = sanitizeText(body.message, 80);

      if (roomId === 'lobby' || room.approvedIds.includes(userId) || countOtherOnlineMembers(room, now, userId) === 0) {
        if (roomId !== 'lobby' && !room.approvedIds.includes(userId)) {
          room.approvedIds = [userId];
          room.joinRequests = [];
          room.rejectedUsers = {};
        }
        room.members[userId] = {
          userId,
          name,
          major,
          avatarColor,
          lastSeen: now,
          typingUntil: 0,
          focusStatus: '自习中',
          focusRemainingSec: null,
          focusActive: false,
        };
        room.version += 1;
        scheduleSave();
        broadcastRoom(roomId);
        res.json({ ok: true, snapshot: serializeRoomPayload(roomId, userId) });
        return;
      }

      delete room.rejectedUsers[userId];
      room.joinRequests = room.joinRequests.filter((r) => r.userId !== userId);
      room.joinRequests.push({
        id: `jr_${now}_${Math.random().toString(36).slice(2, 7)}`,
        userId,
        name,
        major,
        avatarColor,
        message: message || undefined,
        createdAt: now,
      });
      pruneRoom(room, now);
      room.version += 1;
      scheduleSave();
      broadcastRoom(roomId);
      res.json({ ok: true, snapshot: serializeRoomPayload(roomId, userId) });
      return;
    }

    if (action === 'cancelJoinRequest') {
      const roomId = sanitizeRoom(body.room);
      const userId = sanitizeText(body.userId, 64);
      const room = getRoom(roomId);
      if (userId) {
        const before = room.joinRequests.length;
        room.joinRequests = room.joinRequests.filter((r) => r.userId !== userId);
        if (room.joinRequests.length !== before) {
          room.version += 1;
          scheduleSave();
          broadcastRoom(roomId);
        }
      }
      res.json({ ok: true });
      return;
    }

    if (action === 'respondJoinRequest') {
      const roomId = sanitizeRoom(body.room);
      const responderId = sanitizeText(body.responderId, 64);
      const targetUserId = sanitizeText(body.targetUserId, 64);
      const decision = body.decision === 'approve' ? 'approve' : body.decision === 'reject' ? 'reject' : '';
      if (!responderId || !targetUserId || !decision) {
        res.status(400).json({ error: 'Invalid response payload' });
        return;
      }
      const room = getRoom(roomId);
      if (!isUserApproved(roomId, room, responderId)) {
        res.status(403).json({ error: 'Not authorized to approve requests' });
        return;
      }
      room.joinRequests = room.joinRequests.filter((r) => r.userId !== targetUserId);
      if (decision === 'approve') {
        if (!room.approvedIds.includes(targetUserId)) {
          room.approvedIds.push(targetUserId);
        }
        delete room.rejectedUsers[targetUserId];
      } else {
        room.rejectedUsers[targetUserId] = now;
      }
      room.version += 1;
      scheduleSave();
      broadcastRoom(roomId);
      res.json({ ok: true, snapshot: serializeRoomPayload(roomId, responderId) });
      return;
    }

    if (action === 'leave') {
      const roomId = sanitizeRoom(body.room);
      const userId = sanitizeText(body.userId, 64);
      const room = getRoom(roomId);
      if (userId && room.members[userId]) {
        room.members[userId].typingUntil = 0;
        room.members[userId].lastSeen = now - ONLINE_WINDOW_MS - 1000;
        room.version += 1;
        scheduleSave();
        broadcastRoom(roomId);
      }
      res.json({ ok: true });
      return;
    }

    if (action === 'sendMessage') {
      const roomId = sanitizeRoom(body.room);
      const senderId = sanitizeText(body.senderId, 64);
      const senderName = sanitizeText(body.senderName, 28) || '探索者';
      const senderColor = sanitizeText(body.senderColor, 20) || '#D4A373';
      const text = sanitizeText(body.text, 600);
      const clientId = sanitizeText(body.clientId, 64);

      if (!senderId || !text) {
        res.status(400).json({ error: 'Invalid message payload' });
        return;
      }

      const room = getRoom(roomId);
      if (!isUserApproved(roomId, room, senderId)) {
        res.status(403).json({ error: 'Room approval required' });
        return;
      }

      // Idempotency guard against duplicate retries
      if (clientId) {
        const existing = room.messages.find((m) => m.clientId === clientId);
        if (existing) {
          res.json({ message: existing, snapshot: serializeRoomPayload(roomId, senderId) });
          return;
        }
      }

      let replyTo: ReplyPreview | null = null;
      if (body.replyTo && typeof body.replyTo === 'object') {
        const rid = sanitizeText(body.replyTo.id, 64);
        const rName = sanitizeText(body.replyTo.senderName, 28);
        const rText = sanitizeText(body.replyTo.text, 120);
        if (rid && rText) {
          replyTo = { id: rid, senderName: rName || '同学', text: rText };
        }
      }

      const message: ChatMessage = {
        id: `msg_${now}_${Math.random().toString(36).slice(2, 8)}`,
        clientId: clientId || undefined,
        room: roomId,
        senderId,
        senderName,
        senderColor,
        text,
        createdAt: now,
        replyTo,
        reactions: {},
        readBy: [senderId],
      };

      room.messages.push(message);
      if (room.members[senderId]) {
        room.members[senderId].typingUntil = 0;
        room.members[senderId].lastSeen = now;
      }
      pruneRoom(room, now);
      room.version += 1;
      scheduleSave();
      broadcastRoom(roomId);

      res.json({ message, snapshot: serializeRoomPayload(roomId, senderId) });
      return;
    }

    if (action === 'markRead') {
      const roomId = sanitizeRoom(body.room);
      const userId = sanitizeText(body.userId, 64);
      if (!userId) {
        res.status(400).json({ error: 'Missing userId' });
        return;
      }
      const room = getRoom(roomId);
      if (!isUserApproved(roomId, room, userId)) {
        res.status(403).json({ error: 'Room approval required' });
        return;
      }
      let changed = false;
      for (const msg of room.messages) {
        if (msg.senderId !== userId && !msg.readBy.includes(userId)) {
          msg.readBy.push(userId);
          changed = true;
        }
      }
      if (changed) {
        room.version += 1;
        scheduleSave();
        broadcastRoom(roomId);
      }
      res.json({ ok: true, changed });
      return;
    }

    if (action === 'react') {
      const roomId = sanitizeRoom(body.room);
      const messageId = sanitizeText(body.messageId, 64);
      const userId = sanitizeText(body.userId, 64);
      const emoji = sanitizeText(body.emoji, 8);
      const allowedEmojis = new Set(['❤️', '🔥', '🙏', '👏']);
      if (!messageId || !userId || !allowedEmojis.has(emoji)) {
        res.status(400).json({ error: 'Invalid reaction' });
        return;
      }
      const room = getRoom(roomId);
      if (!isUserApproved(roomId, room, userId)) {
        res.status(403).json({ error: 'Room approval required' });
        return;
      }
      const msg = room.messages.find((m) => m.id === messageId);
      if (!msg) {
        res.status(404).json({ error: 'Message not found' });
        return;
      }
      const list = msg.reactions[emoji] || [];
      if (list.includes(userId)) {
        msg.reactions[emoji] = list.filter((id) => id !== userId);
        if (msg.reactions[emoji].length === 0) delete msg.reactions[emoji];
      } else {
        msg.reactions[emoji] = [...list, userId];
      }
      room.version += 1;
      scheduleSave();
      broadcastRoom(roomId);
      res.json({ ok: true, reactions: msg.reactions });
      return;
    }

    if (action === 'nudge') {
      const roomId = sanitizeRoom(body.room);
      const fromId = sanitizeText(body.fromId, 64);
      const fromName = sanitizeText(body.fromName, 28) || '同学';
      const toId = sanitizeText(body.toId, 64);
      const toName = sanitizeText(body.toName, 28) || '同学';
      if (!fromId || !toId) {
        res.status(400).json({ error: 'Invalid nudge' });
        return;
      }
      const room = getRoom(roomId);
      if (!isUserApproved(roomId, room, fromId)) {
        res.status(403).json({ error: 'Room approval required' });
        return;
      }
      const event: NudgeEvent = {
        id: `nudge_${now}_${Math.random().toString(36).slice(2, 7)}`,
        room: roomId,
        fromId,
        fromName,
        toId,
        toName,
        createdAt: now,
      };
      room.nudges.push(event);
      pruneRoom(room, now);
      room.version += 1;
      scheduleSave();
      broadcastRoom(roomId);
      res.json({ ok: true, nudge: event });
      return;
    }

    if (action === 'treeholePost') {
      const authorId = sanitizeText(body.authorId, 64);
      const mood = sanitizeText(body.mood, 20) || '倾诉';
      const text = sanitizeText(body.text, 500);
      if (!authorId || !text) {
        res.status(400).json({ error: 'Invalid treehole post' });
        return;
      }
      const post: TreeholePost = {
        id: `th_${now}_${Math.random().toString(36).slice(2, 7)}`,
        authorId,
        mood,
        text,
        createdAt: now,
        replies: [],
      };
      store.treehole.unshift(post);
      if (store.treehole.length > MAX_TREEHOLE_POSTS) {
        store.treehole = store.treehole.slice(0, MAX_TREEHOLE_POSTS);
      }
      scheduleSave();
      res.json({ ok: true, post, posts: store.treehole });
      return;
    }

    if (action === 'treeholeReply') {
      const postId = sanitizeText(body.postId, 64);
      const authorName = sanitizeText(body.authorName, 28) || '匿名同行者';
      const text = sanitizeText(body.text, 400);
      const verseRef = sanitizeText(body.verseRef, 48);
      if (!postId || !text) {
        res.status(400).json({ error: 'Invalid reply' });
        return;
      }
      const post = store.treehole.find((p) => p.id === postId);
      if (!post) {
        res.status(404).json({ error: 'Post not found' });
        return;
      }
      const reply: TreeholeReply = {
        id: `thr_${now}_${Math.random().toString(36).slice(2, 7)}`,
        authorName,
        text,
        verseRef: verseRef || undefined,
        createdAt: now,
      };
      post.replies.push(reply);
      scheduleSave();
      res.json({ ok: true, reply, posts: store.treehole });
      return;
    }

    res.status(400).json({ error: 'Unknown action' });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Oasis & Stone server running at http://0.0.0.0:${PORT}`);
  });
}

startServer();
