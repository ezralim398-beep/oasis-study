import { getStore } from '@netlify/blobs';

const STORE_NAME = 'oasis-and-stone-sync';
const MAX_MESSAGES_PER_ROOM = 200;
const MAX_NUDGES_PER_ROOM = 40;
const MAX_TREEHOLE_POSTS = 150;
const ONLINE_WINDOW_MS = 22_000;
const RECENT_WINDOW_MS = 10 * 60_000;
const ALLOWED_EMOJIS = new Set(['❤️', '🔥', '🙏', '👏']);

function sanitizeText(input, maxLen) {
  if (typeof input !== 'string') return '';
  return input.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').trim().slice(0, maxLen);
}

function sanitizeRoom(input) {
  const raw = typeof input === 'string' ? input.trim().toLowerCase() : 'lobby';
  if (raw === 'lobby' || raw === '') return 'lobby';
  const cleaned = raw.replace(/[^a-z0-9_-]/g, '').slice(0, 16);
  return cleaned || 'lobby';
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate',
    },
  });
}

async function readRoom(store, roomId) {
  const data = await store.get(`room:${roomId}`, { type: 'json' });
  if (data && typeof data === 'object') {
    return {
      members: data.members && typeof data.members === 'object' ? data.members : {},
      messages: Array.isArray(data.messages) ? data.messages : [],
      nudges: Array.isArray(data.nudges) ? data.nudges : [],
      version: typeof data.version === 'number' ? data.version : 1,
    };
  }
  return { members: {}, messages: [], nudges: [], version: 1 };
}

async function writeRoom(store, roomId, room) {
  await store.setJSON(`room:${roomId}`, room);
}

function pruneRoom(room, now) {
  for (const [uid, member] of Object.entries(room.members)) {
    if (now - member.lastSeen > RECENT_WINDOW_MS) {
      delete room.members[uid];
    }
  }
  if (room.messages.length > MAX_MESSAGES_PER_ROOM) {
    room.messages = room.messages.slice(-MAX_MESSAGES_PER_ROOM);
  }
  room.nudges = room.nudges.filter((n) => now - n.createdAt < 60_000).slice(-MAX_NUDGES_PER_ROOM);
}

function serializeRoom(roomId, room, viewerId, now) {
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

  const nudgesForViewer = viewerId
    ? room.nudges.filter((n) => n.toId === viewerId && now - n.createdAt < 30_000)
    : [];

  return {
    room: roomId,
    serverTime: now,
    version: room.version,
    onlineCount: members.filter((m) => m.isOnline).length,
    members,
    messages: room.messages,
    nudges: nudgesForViewer,
  };
}

export default async (req) => {
  const store = getStore(STORE_NAME);
  const url = new URL(req.url);
  const now = Date.now();

  if (req.method === 'OPTIONS') {
    return new Response(null, { status: 204 });
  }

  if (req.method === 'GET') {
    const type = url.searchParams.get('type') || 'room';
    const userId = sanitizeText(url.searchParams.get('userId'), 64);

    if (type === 'treehole') {
      const posts = (await store.get('treehole:posts', { type: 'json' })) || [];
      return jsonResponse({ serverTime: now, posts: Array.isArray(posts) ? posts : [] });
    }

    const roomId = sanitizeRoom(url.searchParams.get('room'));
    const isStream = url.searchParams.get('stream') === '1';

    // Short-lived SSE stream (20s window inside serverless execution limit, auto-reconnects cleanly)
    if (isStream) {
      const encoder = new TextEncoder();
      const stream = new ReadableStream({
        async start(controller) {
          let lastVersion = -1;
          const startedAt = Date.now();
          try {
            while (Date.now() - startedAt < 18_000) {
              const tickNow = Date.now();
              const room = await readRoom(store, roomId);
              if (room.version !== lastVersion) {
                lastVersion = room.version;
                const payload = serializeRoom(roomId, room, userId, tickNow);
                controller.enqueue(encoder.encode(`event: sync\ndata: ${JSON.stringify(payload)}\n\n`));
              }
              await new Promise((r) => setTimeout(r, 1000));
            }
          } catch {
            // Stream closed by client
          } finally {
            try {
              controller.close();
            } catch {
              // Already closed
            }
          }
        },
      });

      return new Response(stream, {
        status: 200,
        headers: {
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache, no-transform',
          Connection: 'keep-alive',
        },
      });
    }

    // Fast 1s incremental poll + auto read-receipt update
    const room = await readRoom(store, roomId);
    if (userId) {
      let readChanged = false;
      for (const msg of room.messages) {
        if (msg.senderId !== userId && !msg.readBy.includes(userId)) {
          msg.readBy.push(userId);
          readChanged = true;
        }
      }
      if (readChanged) {
        room.version += 1;
        await writeRoom(store, roomId, room);
      }
    }
    return jsonResponse(serializeRoom(roomId, room, userId, now));
  }

  if (req.method === 'POST') {
    let body = {};
    try {
      body = await req.json();
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400);
    }

    const action = sanitizeText(body.action, 32);

    if (action === 'heartbeat') {
      const roomId = sanitizeRoom(body.room);
      const userId = sanitizeText(body.userId, 64);
      if (!userId) return jsonResponse({ error: 'Missing userId' }, 400);

      const room = await readRoom(store, roomId);
      const prev = room.members[userId];
      room.members[userId] = {
        userId,
        name: sanitizeText(body.name, 28) || prev?.name || '探索者',
        major: sanitizeText(body.major, 36) || '',
        avatarColor: sanitizeText(body.avatarColor, 20) || prev?.avatarColor || '#D4A373',
        lastSeen: now,
        typingUntil: body.typing ? now + 3800 : 0,
        focusStatus: sanitizeText(body.focusStatus, 40) || '自习中',
        focusActive: Boolean(body.focusActive),
        focusRemainingSec:
          typeof body.focusRemainingSec === 'number' && Number.isFinite(body.focusRemainingSec)
            ? Math.max(0, Math.floor(body.focusRemainingSec))
            : null,
      };
      room.version += 1;
      await writeRoom(store, roomId, room);
      return jsonResponse(serializeRoom(roomId, room, userId, now));
    }

    if (action === 'leave') {
      const roomId = sanitizeRoom(body.room);
      const userId = sanitizeText(body.userId, 64);
      const room = await readRoom(store, roomId);
      if (userId && room.members[userId]) {
        room.members[userId].typingUntil = 0;
        room.members[userId].lastSeen = now - ONLINE_WINDOW_MS - 1000;
        room.version += 1;
        await writeRoom(store, roomId, room);
      }
      return jsonResponse({ ok: true });
    }

    if (action === 'sendMessage') {
      const roomId = sanitizeRoom(body.room);
      const senderId = sanitizeText(body.senderId, 64);
      const senderName = sanitizeText(body.senderName, 28) || '探索者';
      const senderColor = sanitizeText(body.senderColor, 20) || '#D4A373';
      const text = sanitizeText(body.text, 600);
      const clientId = sanitizeText(body.clientId, 64);
      if (!senderId || !text) return jsonResponse({ error: 'Invalid message payload' }, 400);

      const room = await readRoom(store, roomId);
      if (clientId) {
        const existing = room.messages.find((m) => m.clientId === clientId);
        if (existing) {
          return jsonResponse({ message: existing, snapshot: serializeRoom(roomId, room, senderId, now) });
        }
      }

      let replyTo = null;
      if (body.replyTo && typeof body.replyTo === 'object') {
        const rid = sanitizeText(body.replyTo.id, 64);
        const rName = sanitizeText(body.replyTo.senderName, 28);
        const rText = sanitizeText(body.replyTo.text, 120);
        if (rid && rText) replyTo = { id: rid, senderName: rName || '同学', text: rText };
      }

      const message = {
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
      await writeRoom(store, roomId, room);
      return jsonResponse({ message, snapshot: serializeRoom(roomId, room, senderId, now) });
    }

    if (action === 'markRead') {
      const roomId = sanitizeRoom(body.room);
      const userId = sanitizeText(body.userId, 64);
      if (!userId) return jsonResponse({ error: 'Missing userId' }, 400);
      const room = await readRoom(store, roomId);
      let changed = false;
      for (const msg of room.messages) {
        if (msg.senderId !== userId && !msg.readBy.includes(userId)) {
          msg.readBy.push(userId);
          changed = true;
        }
      }
      if (changed) {
        room.version += 1;
        await writeRoom(store, roomId, room);
      }
      return jsonResponse({ ok: true, changed });
    }

    if (action === 'react') {
      const roomId = sanitizeRoom(body.room);
      const messageId = sanitizeText(body.messageId, 64);
      const userId = sanitizeText(body.userId, 64);
      const emoji = sanitizeText(body.emoji, 8);
      if (!messageId || !userId || !ALLOWED_EMOJIS.has(emoji)) {
        return jsonResponse({ error: 'Invalid reaction' }, 400);
      }
      const room = await readRoom(store, roomId);
      const msg = room.messages.find((m) => m.id === messageId);
      if (!msg) return jsonResponse({ error: 'Message not found' }, 404);
      const list = msg.reactions[emoji] || [];
      if (list.includes(userId)) {
        msg.reactions[emoji] = list.filter((id) => id !== userId);
        if (msg.reactions[emoji].length === 0) delete msg.reactions[emoji];
      } else {
        msg.reactions[emoji] = [...list, userId];
      }
      room.version += 1;
      await writeRoom(store, roomId, room);
      return jsonResponse({ ok: true, reactions: msg.reactions });
    }

    if (action === 'nudge') {
      const roomId = sanitizeRoom(body.room);
      const fromId = sanitizeText(body.fromId, 64);
      const fromName = sanitizeText(body.fromName, 28) || '同学';
      const toId = sanitizeText(body.toId, 64);
      const toName = sanitizeText(body.toName, 28) || '同学';
      if (!fromId || !toId) return jsonResponse({ error: 'Invalid nudge' }, 400);
      const room = await readRoom(store, roomId);
      const event = {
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
      await writeRoom(store, roomId, room);
      return jsonResponse({ ok: true, nudge: event });
    }

    if (action === 'treeholePost') {
      const authorId = sanitizeText(body.authorId, 64);
      const mood = sanitizeText(body.mood, 20) || '倾诉';
      const text = sanitizeText(body.text, 500);
      if (!authorId || !text) return jsonResponse({ error: 'Invalid post' }, 400);
      const existing = (await store.get('treehole:posts', { type: 'json' })) || [];
      const posts = Array.isArray(existing) ? existing : [];
      const post = {
        id: `th_${now}_${Math.random().toString(36).slice(2, 7)}`,
        authorId,
        mood,
        text,
        createdAt: now,
        replies: [],
      };
      posts.unshift(post);
      const trimmed = posts.slice(0, MAX_TREEHOLE_POSTS);
      await store.setJSON('treehole:posts', trimmed);
      return jsonResponse({ ok: true, post, posts: trimmed });
    }

    if (action === 'treeholeReply') {
      const postId = sanitizeText(body.postId, 64);
      const authorName = sanitizeText(body.authorName, 28) || '匿名同行者';
      const text = sanitizeText(body.text, 400);
      const verseRef = sanitizeText(body.verseRef, 48);
      if (!postId || !text) return jsonResponse({ error: 'Invalid reply' }, 400);
      const existing = (await store.get('treehole:posts', { type: 'json' })) || [];
      const posts = Array.isArray(existing) ? existing : [];
      const post = posts.find((p) => p.id === postId);
      if (!post) return jsonResponse({ error: 'Post not found' }, 404);
      const reply = {
        id: `thr_${now}_${Math.random().toString(36).slice(2, 7)}`,
        authorName,
        text,
        verseRef: verseRef || undefined,
        createdAt: now,
      };
      post.replies.push(reply);
      await store.setJSON('treehole:posts', posts);
      return jsonResponse({ ok: true, reply, posts });
    }

    return jsonResponse({ error: 'Unknown action' }, 400);
  }

  return jsonResponse({ error: 'Method not allowed' }, 405);
};
