import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Send,
  Copy,
  Check,
  CheckCheck,
  Clock,
  Lamp,
  Reply,
  X,
  UserPen,
  Users,
  MessageSquareHeart,
  BookMarked,
  RefreshCw,
  LogIn,
  ShieldCheck,
  UserPlus,
  ArrowLeft,
  Bell,
  BellOff,
  BellRing,
} from 'lucide-react';
import { comfortVerses } from '../data/wisdomCards';
import type {
  ChatMessage,
  JoinRequest,
  MemberPresence,
  ReplyPreview,
  RoomAccessStatus,
  RoomSnapshot,
  TreeholePost,
  UserProfile,
} from '../types';
import { audioEngine } from '../utils/audioEngine';
import {
  getNotificationPermission,
  isIosSafariNotStandalone,
  loadNotificationsEnabled,
  requestNotificationPermission,
  saveNotificationsEnabled,
  showStudyNotification,
  type NotifyPermissionState,
} from '../utils/notifications';

interface CommunityModuleProps {
  profile: UserProfile;
  onUpdateProfile: (next: Partial<UserProfile>) => void;
  roomId: string;
  onChangeRoom: (nextRoom: string) => void;
  focusState: {
    active: boolean;
    remainingSec: number | null;
    label: string;
  };
  onIncomingNudge: (fromName: string) => void;
}

const REACTION_EMOJIS = ['❤️', '🔥', '🙏', '👏'] as const;
const TREEHOLE_MOODS = ['学业压力', '人际困惑', '未来迷茫', '深夜emo', '小小感恩'] as const;

function formatTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatFocusRemaining(sec: number | null): string {
  if (sec === null) return '';
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function formatLastSeen(lastSeen: number, now: number): string {
  const diffMin = Math.max(0, Math.floor((now - lastSeen) / 60_000));
  if (diffMin <= 1) return '刚刚在线';
  return `${diffMin} 分钟前在线`;
}

export const CommunityModule: React.FC<CommunityModuleProps> = ({
  profile,
  onUpdateProfile,
  roomId,
  onChangeRoom,
  focusState,
  onIncomingNudge,
}) => {
  const [subTab, setSubTab] = useState<'chat' | 'treehole'>('chat');

  // Room & profile UI controls
  const [privateCodeInput, setPrivateCodeInput] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [editingProfile, setEditingProfile] = useState(false);
  const [draftName, setDraftName] = useState(profile.name);
  const [draftMajor, setDraftMajor] = useState(profile.major);

  // Real-time room state (server authoritative + optimistic pending queue)
  const [members, setMembers] = useState<MemberPresence[]>([]);
  const [serverMessages, setServerMessages] = useState<ChatMessage[]>([]);
  const [pendingMessages, setPendingMessages] = useState<ChatMessage[]>([]);
  const [serverTime, setServerTime] = useState<number>(Date.now());
  const [syncMode, setSyncMode] = useState<'sse' | 'poll'>('sse');
  const [connectionError, setConnectionError] = useState(false);

  // Private room access gate & approval queue
  const [accessStatus, setAccessStatus] = useState<RoomAccessStatus>(
    roomId === 'lobby' ? 'approved' : 'required'
  );
  const [accessChecked, setAccessChecked] = useState<boolean>(roomId === 'lobby');
  const [roomOnlineCount, setRoomOnlineCount] = useState<number>(0);
  const [joinRequests, setJoinRequests] = useState<JoinRequest[]>([]);
  const [joinNote, setJoinNote] = useState('');
  const [requestingJoin, setRequestingJoin] = useState(false);
  const [respondingUserId, setRespondingUserId] = useState<string | null>(null);

  // Mobile / desktop system notification preference
  const [notifyPermission, setNotifyPermission] = useState<NotifyPermissionState>(() =>
    getNotificationPermission()
  );
  const [notifyEnabled, setNotifyEnabled] = useState<boolean>(() => loadNotificationsEnabled());
  const [notifyTip, setNotifyTip] = useState<string | null>(null);

  // Composer state
  const [draftText, setDraftText] = useState('');
  const [replyTarget, setReplyTarget] = useState<ReplyPreview | null>(null);
  const [activeActionMsgId, setActiveActionMsgId] = useState<string | null>(null);
  const [nudgeSentTip, setNudgeSentTip] = useState<string | null>(null);

  // Treehole state (100% real community posts)
  const [treeholeView, setTreeholeView] = useState<'square' | 'mine'>('square');
  const [treeholePosts, setTreeholePosts] = useState<TreeholePost[]>([]);
  const [treeholeLoading, setTreeholeLoading] = useState(false);
  const [newPostMood, setNewPostMood] = useState<string>(TREEHOLE_MOODS[0]);
  const [newPostText, setNewPostText] = useState('');
  const [postingTreehole, setPostingTreehole] = useState(false);
  const [replyingPostId, setReplyingPostId] = useState<string | null>(null);
  const [replyPostText, setReplyPostText] = useState('');
  const [replyVerseRef, setReplyVerseRef] = useState('');
  const [showVersePicker, setShowVersePicker] = useState(false);

  const chatEndRef = useRef<HTMLDivElement | null>(null);
  const seenMsgIdsRef = useRef<Set<string>>(new Set());
  const seenNudgeIdsRef = useRef<Set<string>>(new Set());
  const seenRequestIdsRef = useRef<Set<string>>(new Set());
  const prevAccessStatusRef = useRef<RoomAccessStatus>(roomId === 'lobby' ? 'approved' : 'required');
  const subTabRef = useRef<'chat' | 'treehole'>(subTab);
  const initialLoadedRef = useRef<boolean>(false);
  const lastTypingSentRef = useRef<number>(0);
  const typingStopTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    subTabRef.current = subTab;
  }, [subTab]);

  const showNotifyHint = useCallback((msg: string) => {
    setNotifyTip(msg);
    setTimeout(() => setNotifyTip(null), 4200);
  }, []);

  const handleToggleNotifications = async () => {
    if (notifyEnabled && notifyPermission === 'granted') {
      saveNotificationsEnabled(false);
      setNotifyEnabled(false);
      showNotifyHint('已暂停手机消息通知');
      return;
    }

    if (notifyPermission === 'unsupported') {
      if (isIosSafariNotStandalone()) {
        showNotifyHint('iPhone 请先点击 Safari「分享 → 添加到主屏幕」，从桌面打开即可开启通知');
      } else {
        showNotifyHint('当前浏览器不支持系统通知，请使用 Chrome / Edge / Safari 16.4+');
      }
      return;
    }

    if (notifyPermission === 'denied') {
      showNotifyHint('通知权限已被浏览器拦截，请在系统或浏览器网站设置中允许通知');
      return;
    }

    if (notifyPermission === 'granted') {
      saveNotificationsEnabled(true);
      setNotifyEnabled(true);
      showNotifyHint('已开启手机消息通知');
      void showStudyNotification({
        title: 'Oasis & Stone 通知已开启',
        body: '切到后台或锁屏时，收到新消息、点灯与入房请求将及时提醒你。',
        tag: 'oasis-notify-test',
        roomId,
      });
      return;
    }

    const result = await requestNotificationPermission();
    setNotifyPermission(result);
    if (result === 'granted') {
      setNotifyEnabled(true);
      showNotifyHint('手机消息通知已开启');
      void showStudyNotification({
        title: 'Oasis & Stone 通知已开启',
        body: '切到后台时，收到新消息、点灯与入房请求将及时提醒你。',
        tag: 'oasis-notify-test',
        roomId,
      });
    } else if (result === 'denied') {
      setNotifyEnabled(false);
      showNotifyHint('你已拒绝通知权限，如需开启请在浏览器设置中放行');
    }
  };

  const sendHeartbeat = useCallback(
    async (typing = false) => {
      try {
        const res = await fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'heartbeat',
            room: roomId,
            userId: profile.userId,
            name: profile.name,
            major: profile.major,
            avatarColor: profile.avatarColor,
            typing,
            focusActive: focusState.active,
            focusRemainingSec: focusState.remainingSec,
            focusStatus: focusState.label,
          }),
        });
        if (!res.ok) return;
        setConnectionError(false);
      } catch {
        setConnectionError(true);
      }
    },
    [roomId, profile, focusState]
  );

  const applySnapshot = useCallback(
    (snap: RoomSnapshot) => {
      setConnectionError(false);
      setServerTime(snap.serverTime || Date.now());
      const nextStatus: RoomAccessStatus =
        snap.room === 'lobby' ? 'approved' : snap.accessStatus || 'approved';
      const prevStatus = prevAccessStatusRef.current;
      prevAccessStatusRef.current = nextStatus;

      setAccessStatus(nextStatus);
      setAccessChecked(true);
      setRoomOnlineCount(typeof snap.onlineCount === 'number' ? snap.onlineCount : 0);

      if (nextStatus !== 'approved') {
        setMembers([]);
        setServerMessages([]);
        setJoinRequests([]);
        initialLoadedRef.current = true;
        return;
      }

      // If requester was just approved from waiting screen, announce presence & play chime
      if (prevStatus === 'pending' && nextStatus === 'approved') {
        audioEngine.playNudgeChime();
        sendHeartbeat(false);
        void showStudyNotification({
          title: `已获准进入房间 #${roomId}`,
          body: '房内同学已同意你的入房请求，点击回到自习室。',
          tag: `oasis-approved-${roomId}`,
          roomId,
          onlyWhenHidden: subTabRef.current === 'chat',
        });
      }

      setMembers(snap.members || []);
      const incomingReqs = snap.joinRequests || [];
      setJoinRequests(incomingReqs);

      const newRequests: JoinRequest[] = [];
      for (const req of incomingReqs) {
        if (!seenRequestIdsRef.current.has(req.id)) {
          seenRequestIdsRef.current.add(req.id);
          if (initialLoadedRef.current && req.userId !== profile.userId) {
            newRequests.push(req);
          }
        }
      }
      if (newRequests.length > 0) {
        audioEngine.playMessagePop();
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate?.([40, 30, 40]);
        }
        const latestReq = newRequests[newRequests.length - 1];
        void showStudyNotification({
          title: `房间 #${roomId} · 新入房请求`,
          body: latestReq.message
            ? `${latestReq.name}：${latestReq.message}`
            : `${latestReq.name} 申请加入私密自习房`,
          tag: `oasis-req-${roomId}`,
          roomId,
          onlyWhenHidden: subTabRef.current === 'chat',
        });
      }

      const incoming = snap.messages || [];
      setServerMessages(incoming);

      // Reconcile optimistic pending messages
      const confirmedClientIds = new Set(incoming.map((m) => m.clientId).filter(Boolean));
      setPendingMessages((prev) => prev.filter((pm) => !pm.clientId || !confirmedClientIds.has(pm.clientId)));

      // Notify on genuinely new messages from other real users
      const newFromOthers: ChatMessage[] = [];
      for (const m of incoming) {
        if (!seenMsgIdsRef.current.has(m.id)) {
          seenMsgIdsRef.current.add(m.id);
          if (initialLoadedRef.current && m.senderId !== profile.userId) {
            newFromOthers.push(m);
          }
        }
      }

      // Check unread messages from others -> markRead so sender gets blue ✓✓
      const hasUnread = incoming.some(
        (m) => m.senderId !== profile.userId && !m.readBy.includes(profile.userId)
      );
      if (hasUnread) {
        fetch('/api/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: 'markRead', room: roomId, userId: profile.userId }),
        }).catch(() => undefined);
      }

      if (newFromOthers.length > 0) {
        audioEngine.playMessagePop();
        if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
          navigator.vibrate?.(35);
        }
        const latestMsg = newFromOthers[newFromOthers.length - 1];
        const roomLabel = roomId === 'lobby' ? '公共自习大厅' : `房间 #${roomId}`;
        void showStudyNotification({
          title: `${latestMsg.senderName} · ${roomLabel}`,
          body:
            newFromOthers.length > 1
              ? `[${newFromOthers.length}条新消息] ${latestMsg.text}`
              : latestMsg.text,
          tag: `oasis-msg-${roomId}`,
          roomId,
          onlyWhenHidden: subTabRef.current === 'chat',
        });
      }

      // Incoming targeted nudges ("点灯提醒")
      for (const n of snap.nudges || []) {
        if (!seenNudgeIdsRef.current.has(n.id)) {
          seenNudgeIdsRef.current.add(n.id);
          if (n.fromId !== profile.userId) {
            onIncomingNudge(n.fromName);
            void showStudyNotification({
              title: '自习点灯提醒',
              body: `${n.fromName} 为你点亮了一盏自习灯，一起专注吧！`,
              tag: `oasis-nudge-${roomId}`,
              roomId,
              onlyWhenHidden: subTabRef.current === 'chat',
            });
          }
        }
      }

      initialLoadedRef.current = true;
    },
    [profile.userId, roomId, onIncomingNudge, sendHeartbeat]
  );

  // Connect via SSE with automatic 1-second incremental polling fallback
  useEffect(() => {
    initialLoadedRef.current = false;
    seenMsgIdsRef.current.clear();
    seenRequestIdsRef.current.clear();
    setServerMessages([]);
    setPendingMessages([]);
    setMembers([]);
    setJoinRequests([]);
    setJoinNote('');
    const initStatus: RoomAccessStatus = roomId === 'lobby' ? 'approved' : 'required';
    prevAccessStatusRef.current = initStatus;
    setAccessStatus(initStatus);
    setAccessChecked(roomId === 'lobby');

    let closed = false;
    let eventSource: EventSource | null = null;
    let pollTimer: ReturnType<typeof setInterval> | null = null;
    let sseFailures = 0;

    const startPolling = () => {
      if (closed || pollTimer) return;
      setSyncMode('poll');
      const pollOnce = async () => {
        if (closed) return;
        try {
          const res = await fetch(
            `/api/sync?room=${encodeURIComponent(roomId)}&userId=${encodeURIComponent(profile.userId)}`,
            { cache: 'no-store' }
          );
          if (!res.ok) throw new Error('poll failed');
          const snap = (await res.json()) as RoomSnapshot;
          if (!closed) applySnapshot(snap);
        } catch {
          if (!closed) setConnectionError(true);
        }
      };
      pollOnce();
      pollTimer = setInterval(pollOnce, 1000);
    };

    const connectSse = () => {
      if (closed || typeof EventSource === 'undefined') {
        startPolling();
        return;
      }
      try {
        const url = `/api/sync?room=${encodeURIComponent(roomId)}&userId=${encodeURIComponent(profile.userId)}&stream=1`;
        eventSource = new EventSource(url);
        eventSource.addEventListener('sync', (ev) => {
          sseFailures = 0;
          setSyncMode('sse');
          try {
            const snap = JSON.parse((ev as MessageEvent).data) as RoomSnapshot;
            applySnapshot(snap);
          } catch {
            // Ignore malformed event
          }
        });
        eventSource.onerror = () => {
          sseFailures += 1;
          if (sseFailures >= 2) {
            eventSource?.close();
            eventSource = null;
            startPolling();
          }
        };
      } catch {
        startPolling();
      }
    };

    // Initial heartbeat & stream
    sendHeartbeat(false);
    connectSse();

    const hbTimer = setInterval(() => {
      sendHeartbeat(false);
    }, 8000);

    return () => {
      closed = true;
      clearInterval(hbTimer);
      if (pollTimer) clearInterval(pollTimer);
      eventSource?.close();
    };
  }, [roomId, profile.userId, applySnapshot, sendHeartbeat]);

  // Notify server when actually leaving a private room so emptied rooms open immediately
  useEffect(() => {
    if (roomId === 'lobby') return;
    const notifyLeave = () => {
      fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        keepalive: true,
        body: JSON.stringify({ action: 'leave', room: roomId, userId: profile.userId }),
      }).catch(() => undefined);
    };
    window.addEventListener('beforeunload', notifyLeave);
    return () => {
      window.removeEventListener('beforeunload', notifyLeave);
      notifyLeave();
    };
  }, [roomId, profile.userId]);

  // Combined sorted message list (server + optimistic pending)
  const allMessages = useMemo(() => {
    const merged = [...serverMessages, ...pendingMessages];
    return merged.sort((a, b) => a.createdAt - b.createdAt);
  }, [serverMessages, pendingMessages]);

  // Auto scroll chat to bottom when new messages arrive
  useEffect(() => {
    if (subTab === 'chat') {
      chatEndRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [allMessages.length, subTab]);

  // Typing indicator list (excluding self)
  const typingPeers = useMemo(
    () => members.filter((m) => m.userId !== profile.userId && m.isTyping),
    [members, profile.userId]
  );

  const onlineMembers = useMemo(() => members.filter((m) => m.isOnline), [members]);

  const handleDraftChange = (val: string) => {
    setDraftText(val);
    const now = Date.now();
    if (val.trim().length > 0 && now - lastTypingSentRef.current > 1500) {
      lastTypingSentRef.current = now;
      sendHeartbeat(true);
    }
    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);
    typingStopTimerRef.current = setTimeout(() => {
      sendHeartbeat(false);
    }, 3200);
  };

  // Optimistic message send (0.01s instant bubble with clock -> ✓ -> blue ✓✓)
  const handleSendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = draftText.trim();
    if (!text) return;

    const clientId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const replySnapshot = replyTarget;
    const optimistic: ChatMessage = {
      id: clientId,
      clientId,
      room: roomId,
      senderId: profile.userId,
      senderName: profile.name,
      senderColor: profile.avatarColor,
      text,
      createdAt: Date.now(),
      replyTo: replySnapshot,
      reactions: {},
      readBy: [profile.userId],
      pending: true,
    };

    setPendingMessages((prev) => [...prev, optimistic]);
    setDraftText('');
    setReplyTarget(null);
    if (typingStopTimerRef.current) clearTimeout(typingStopTimerRef.current);

    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'sendMessage',
          room: roomId,
          clientId,
          senderId: profile.userId,
          senderName: profile.name,
          senderColor: profile.avatarColor,
          text,
          replyTo: replySnapshot,
        }),
      });
      if (!res.ok) throw new Error('send failed');
      const data = await res.json();
      if (data.snapshot) {
        applySnapshot(data.snapshot as RoomSnapshot);
      }
    } catch {
      setPendingMessages((prev) =>
        prev.map((m) => (m.clientId === clientId ? { ...m, pending: false, failed: true } : m))
      );
    }
  };

  const handleReact = async (messageId: string, emoji: string) => {
    setActiveActionMsgId(null);
    // Optimistic local toggle
    setServerMessages((prev) =>
      prev.map((m) => {
        if (m.id !== messageId) return m;
        const list = m.reactions[emoji] || [];
        const nextList = list.includes(profile.userId)
          ? list.filter((id) => id !== profile.userId)
          : [...list, profile.userId];
        const nextReactions = { ...m.reactions };
        if (nextList.length === 0) delete nextReactions[emoji];
        else nextReactions[emoji] = nextList;
        return { ...m, reactions: nextReactions };
      })
    );
    try {
      await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'react',
          room: roomId,
          messageId,
          userId: profile.userId,
          emoji,
        }),
      });
    } catch {
      // Next sync reconciles
    }
  };

  const handleNudgePeer = async (peer: MemberPresence) => {
    try {
      await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'nudge',
          room: roomId,
          fromId: profile.userId,
          fromName: profile.name,
          toId: peer.userId,
          toName: peer.name,
        }),
      });
      setNudgeSentTip(`已为 ${peer.name} 点亮一盏自习灯`);
      setTimeout(() => setNudgeSentTip(null), 2600);
    } catch {
      setNudgeSentTip('点灯发送失败，请检查网络');
      setTimeout(() => setNudgeSentTip(null), 2600);
    }
  };

  const handleJoinPrivateRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const code = privateCodeInput.replace(/[^0-9]/g, '').slice(0, 4);
    if (code.length < 4) return;
    onChangeRoom(code);
    setPrivateCodeInput('');
  };

  const handleRequestJoin = async (e?: React.FormEvent) => {
    e?.preventDefault();
    if (requestingJoin) return;
    setRequestingJoin(true);
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'requestJoin',
          room: roomId,
          userId: profile.userId,
          name: profile.name,
          major: profile.major,
          avatarColor: profile.avatarColor,
          message: joinNote.trim().slice(0, 60),
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.snapshot) {
          applySnapshot(data.snapshot as RoomSnapshot);
        }
      }
    } catch {
      setConnectionError(true);
    } finally {
      setRequestingJoin(false);
    }
  };

  const handleCancelJoinAndBack = async () => {
    if (accessStatus === 'pending') {
      fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'cancelJoinRequest',
          room: roomId,
          userId: profile.userId,
        }),
      }).catch(() => undefined);
    }
    onChangeRoom('lobby');
  };

  const handleRespondJoinRequest = async (targetUserId: string, decision: 'approve' | 'reject') => {
    setRespondingUserId(targetUserId);
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'respondJoinRequest',
          room: roomId,
          responderId: profile.userId,
          targetUserId,
          decision,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.snapshot) {
          applySnapshot(data.snapshot as RoomSnapshot);
        }
      }
    } finally {
      setRespondingUserId(null);
    }
  };

  const handleCopyInvite = async () => {
    const url = new URL(window.location.href);
    url.searchParams.set('room', roomId);
    try {
      await navigator.clipboard.writeText(url.toString());
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 2000);
    } catch {
      setCopiedInvite(false);
    }
  };

  const handleSaveProfile = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanedName = draftName.trim().slice(0, 20);
    const cleanedMajor = draftMajor.trim().slice(0, 28);
    if (!cleanedName) return;
    onUpdateProfile({ name: cleanedName, major: cleanedMajor });
    setEditingProfile(false);
  };

  // Treehole loading & actions
  const fetchTreehole = useCallback(async () => {
    setTreeholeLoading(true);
    try {
      const res = await fetch('/api/sync?type=treehole', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      setTreeholePosts(Array.isArray(data.posts) ? data.posts : []);
    } catch {
      // Ignore
    } finally {
      setTreeholeLoading(false);
    }
  }, []);

  useEffect(() => {
    if (subTab === 'treehole') {
      fetchTreehole();
    }
  }, [subTab, fetchTreehole]);

  const handleSubmitTreehole = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = newPostText.trim();
    if (!text || postingTreehole) return;
    setPostingTreehole(true);
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'treeholePost',
          authorId: profile.userId,
          mood: newPostMood,
          text,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.posts)) setTreeholePosts(data.posts);
        setNewPostText('');
      }
    } finally {
      setPostingTreehole(false);
    }
  };

  const handleSubmitTreeholeReply = async (postId: string) => {
    const text = replyPostText.trim();
    if (!text) return;
    try {
      const res = await fetch('/api/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'treeholeReply',
          postId,
          authorName: profile.name,
          text,
          verseRef: replyVerseRef || undefined,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (Array.isArray(data.posts)) setTreeholePosts(data.posts);
        setReplyingPostId(null);
        setReplyPostText('');
        setReplyVerseRef('');
        setShowVersePicker(false);
      }
    } catch {
      // Ignore
    }
  };

  const visibleTreeholePosts = useMemo(() => {
    if (treeholeView === 'mine') {
      return treeholePosts.filter((p) => p.authorId === profile.userId);
    }
    return treeholePosts;
  }, [treeholePosts, treeholeView, profile.userId]);

  return (
    <div className="space-y-6">
      {/* Sub-navigation bar + Profile Identity Trigger */}
      <div className="flex flex-col gap-4 border-b border-[#1B263B]/10 pb-4 dark:border-[#F4F1EA]/10 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-1 self-start rounded-lg bg-[#1B263B]/6 p-1 dark:bg-[#1B263B]">
          <button
            type="button"
            onClick={() => setSubTab('chat')}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
              subTab === 'chat'
                ? 'bg-white text-[#1B263B] shadow-sm dark:bg-[#0D1B2A] dark:text-[#F4F1EA]'
                : 'text-[#1B263B]/65 hover:text-[#1B263B] dark:text-[#F4F1EA]/65 dark:hover:text-[#F4F1EA]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            实时自习室
          </button>
          <button
            type="button"
            onClick={() => setSubTab('treehole')}
            className={`flex min-h-[38px] items-center gap-1.5 rounded-md px-3.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
              subTab === 'treehole'
                ? 'bg-white text-[#1B263B] shadow-sm dark:bg-[#0D1B2A] dark:text-[#F4F1EA]'
                : 'text-[#1B263B]/65 hover:text-[#1B263B] dark:text-[#F4F1EA]/65 dark:hover:text-[#F4F1EA]'
            }`}
          >
            <MessageSquareHeart className="h-3.5 w-3.5" />
            匿名解忧树洞
          </button>
        </div>

        <button
          type="button"
          onClick={() => {
            setDraftName(profile.name);
            setDraftMajor(profile.major);
            setEditingProfile(true);
          }}
          className="flex min-h-[40px] items-center gap-2.5 self-start rounded-xl border border-[#1B263B]/12 bg-white/75 px-3.5 py-1.5 text-left text-xs transition hover:border-[#D4A373] dark:border-[#F4F1EA]/12 dark:bg-[#1B263B]/70 sm:self-auto"
        >
          <span
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-semibold text-[#0D1B2A]"
            style={{ backgroundColor: profile.avatarColor }}
          >
            {profile.name.slice(0, 1)}
          </span>
          <span className="font-medium text-[#1B263B] dark:text-[#F4F1EA]">{profile.name}</span>
          {profile.major && (
            <span className="hidden text-[#1B263B]/55 dark:text-[#F4F1EA]/55 sm:inline">
              · {profile.major}
            </span>
          )}
          <UserPen className="h-3.5 w-3.5 text-[#D4A373]" />
        </button>
      </div>

      {subTab === 'chat' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left Rail: Room Switcher & Invite */}
          <aside className="space-y-5 lg:col-span-4">
            <div className="rounded-2xl border border-[#1B263B]/10 bg-white/75 p-5 dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/70">
              <h2 className="text-sm font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                自习室通道
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#1B263B]/60 dark:text-[#F4F1EA]/60">
                100% 真人联机，零虚拟机器人。打开两个浏览器窗口或把链接发给室友即可体验毫秒级同步。
              </p>

              <div className="mt-4 space-y-2">
                <button
                  type="button"
                  onClick={() => onChangeRoom('lobby')}
                  className={`flex min-h-[44px] w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-xs font-medium transition ${
                    roomId === 'lobby'
                      ? 'bg-[#1B263B] text-[#F4F1EA] dark:bg-[#D4A373] dark:text-[#0D1B2A]'
                      : 'bg-[#1B263B]/5 text-[#1B263B] hover:bg-[#1B263B]/10 dark:bg-[#0D1B2A]/45 dark:text-[#F4F1EA]'
                  }`}
                >
                  <span>公共自习大厅</span>
                  <span className="font-mono-tab opacity-75">lobby</span>
                </button>

                {roomId !== 'lobby' && (
                  <div className="flex min-h-[44px] w-full items-center justify-between rounded-xl bg-[#1B263B] px-3.5 py-2.5 text-xs font-medium text-[#F4F1EA] dark:bg-[#D4A373] dark:text-[#0D1B2A]">
                    <span>私密自习房 #{roomId}</span>
                    <span>当前所在</span>
                  </div>
                )}
              </div>

              {/* 4-digit private room join form */}
              <form onSubmit={handleJoinPrivateRoom} className="mt-4 flex items-center gap-2">
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={4}
                  value={privateCodeInput}
                  onChange={(e) => setPrivateCodeInput(e.target.value.replace(/[^0-9]/g, '').slice(0, 4))}
                  placeholder="输入4位房号如 2026"
                  className="min-h-[42px] min-w-0 flex-1 rounded-xl border border-[#1B263B]/14 bg-[#F4F1EA]/60 px-3 text-xs text-[#1B263B] placeholder:text-[#1B263B]/40 focus:border-[#D4A373] focus:outline-none dark:border-[#F4F1EA]/15 dark:bg-[#0D1B2A]/60 dark:text-[#F4F1EA] dark:placeholder:text-[#F4F1EA]/40"
                />
                <button
                  type="submit"
                  disabled={privateCodeInput.length < 4}
                  className="flex min-h-[42px] shrink-0 items-center gap-1 rounded-xl bg-[#D4A373] px-3.5 text-xs font-semibold text-[#0D1B2A] transition hover:bg-[#dfb285] disabled:opacity-45 whitespace-nowrap"
                >
                  <LogIn className="h-3.5 w-3.5" />
                  进房
                </button>
              </form>
              <p className="mt-2 flex items-center gap-1.5 text-[11px] text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0 text-[#D4A373]" />
                防乱入保护：空房可直接进入，若房内有人需对方同意
              </p>

              <button
                type="button"
                onClick={handleCopyInvite}
                className="mt-3 flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl border border-[#1B263B]/14 px-3.5 text-xs font-medium text-[#1B263B] transition hover:border-[#D4A373] hover:text-[#1B263B] dark:border-[#F4F1EA]/15 dark:text-[#F4F1EA]"
              >
                {copiedInvite ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#606C38] dark:text-[#B4C67E]" />
                    邀请链接已复制
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5 text-[#D4A373]" />
                    邀请室友（复制 ?room={roomId}）
                  </>
                )}
              </button>
            </div>

            {nudgeSentTip && (
              <div className="rounded-xl bg-[#606C38]/15 px-4 py-2.5 text-xs font-medium text-[#606C38] dark:bg-[#606C38]/30 dark:text-[#CFE09B]">
                {nudgeSentTip}
              </div>
            )}
          </aside>

          {/* Right Main Pane: WhatsApp-Grade Real-Time Chat */}
          <div className="flex h-[620px] flex-col overflow-hidden rounded-2xl border border-[#1B263B]/10 bg-white/85 dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/75 lg:col-span-8">
            {/* Room Header Bar with Live Online Count & Typing Indicator */}
            <div className="border-b border-[#1B263B]/10 px-4 py-3.5 dark:border-[#F4F1EA]/10 sm:px-5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="truncate text-sm font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                      {roomId === 'lobby' ? '公共自习大厅' : `私密房间 #${roomId}`}
                    </h2>
                    {roomId !== 'lobby' && (
                      <ShieldCheck
                        aria-label="已开启入房验证保护"
                        className="h-3.5 w-3.5 shrink-0 text-[#D4A373]"
                      />
                    )}
                    <span className="flex shrink-0 items-center gap-1.5 text-xs text-[#606C38] dark:text-[#B4C67E]">
                      <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse" />
                      <span className="font-mono-tab">
                        {accessStatus === 'approved' ? onlineMembers.length : roomOnlineCount}人在线
                      </span>
                    </span>
                  </div>

                  {/* Real-time Typing Indicator or quiet sync channel */}
                  <div className="mt-0.5 h-4 text-xs">
                    {typingPeers.length > 0 ? (
                      <span className="inline-flex items-center gap-1.5 font-medium text-[#D4A373]">
                        <span>
                          {typingPeers.map((p) => p.name).slice(0, 2).join('、')} 正在输入
                        </span>
                        <span className="inline-flex items-center gap-0.5">
                          <span className="typing-dot-1 h-1 w-1 rounded-full bg-[#D4A373]" />
                          <span className="typing-dot-2 h-1 w-1 rounded-full bg-[#D4A373]" />
                          <span className="typing-dot-3 h-1 w-1 rounded-full bg-[#D4A373]" />
                        </span>
                      </span>
                    ) : connectionError ? (
                      <span className="text-[#B55442] dark:text-[#E59283]">连接重连中…</span>
                    ) : (
                      <span className="text-[#1B263B]/50 dark:text-[#F4F1EA]/50">
                        {syncMode === 'sse' ? '实时流已连接' : '极速同步已连接'} · 已读回执已开启
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleToggleNotifications}
                  title={notifyEnabled ? '点击暂停消息通知' : '开启手机 / 桌面消息通知'}
                  className={`flex h-9 shrink-0 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-medium transition whitespace-nowrap ${
                    notifyEnabled && notifyPermission === 'granted'
                      ? 'border-[#606C38]/35 bg-[#606C38]/12 text-[#606C38] hover:bg-[#606C38]/20 dark:border-[#B4C67E]/35 dark:bg-[#606C38]/25 dark:text-[#CFE09B]'
                      : 'border-[#1B263B]/14 bg-[#F4F1EA]/70 text-[#1B263B]/75 hover:border-[#D4A373] hover:text-[#1B263B] dark:border-[#F4F1EA]/15 dark:bg-[#0D1B2A]/60 dark:text-[#F4F1EA]/80'
                  }`}
                >
                  {notifyEnabled && notifyPermission === 'granted' ? (
                    <>
                      <BellRing className="h-3.5 w-3.5" />
                      <span>通知已开</span>
                    </>
                  ) : notifyPermission === 'denied' ? (
                    <>
                      <BellOff className="h-3.5 w-3.5 opacity-70" />
                      <span>已拦截</span>
                    </>
                  ) : (
                    <>
                      <Bell className="h-3.5 w-3.5 text-[#D4A373]" />
                      <span>开启通知</span>
                    </>
                  )}
                </button>
              </div>

              {notifyTip && (
                <p className="mt-2 rounded-lg bg-[#D4A373]/14 px-3 py-1.5 text-[11px] text-[#8B5E34] dark:text-[#E8C8A0]">
                  {notifyTip}
                </p>
              )}

              {/* Horizontal Online Teammate Strip with Presence Dots & Nudge */}
              {members.length > 0 && (
                <div className="oasis-scroll mt-3 flex items-center gap-2.5 overflow-x-auto pb-1">
                  {members.map((m) => {
                    const isMe = m.userId === profile.userId;
                    return (
                      <div
                        key={m.userId}
                        className="flex shrink-0 items-center gap-2 rounded-xl border border-[#1B263B]/8 bg-[#F4F1EA]/70 px-2.5 py-1.5 dark:border-[#F4F1EA]/10 dark:bg-[#0D1B2A]/55"
                      >
                        <div className="relative">
                          <span
                            className="flex h-7 w-7 items-center justify-center rounded-full text-xs font-semibold text-[#0D1B2A]"
                            style={{ backgroundColor: m.avatarColor || '#D4A373' }}
                          >
                            {m.name.slice(0, 1)}
                          </span>
                          <span
                            title={m.isOnline ? '在线' : '离线'}
                            className={`absolute -right-0.5 -bottom-0.5 h-2.5 w-2.5 rounded-full border-2 border-[#F4F1EA] dark:border-[#0D1B2A] ${
                              m.isOnline ? 'bg-emerald-500' : 'bg-slate-400'
                            }`}
                          />
                        </div>

                        <div className="min-w-0 leading-tight">
                          <p className="max-w-[96px] truncate text-xs font-medium text-[#1B263B] dark:text-[#F4F1EA]">
                            {m.name}
                            {isMe ? ' (我)' : ''}
                          </p>
                          <p className="font-mono-tab max-w-[120px] truncate text-[11px] text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                            {!m.isOnline
                              ? formatLastSeen(m.lastSeen, serverTime)
                              : m.focusActive && m.focusRemainingSec !== null
                                ? `专注中 · ${formatFocusRemaining(m.focusRemainingSec)}`
                                : m.major || '在线自习中'}
                          </p>
                        </div>

                        {!isMe && m.isOnline && (
                          <button
                            type="button"
                            onClick={() => handleNudgePeer(m)}
                            title={`为 ${m.name} 点灯提醒`}
                            className="flex h-7 shrink-0 items-center gap-1 rounded-lg bg-[#D4A373]/18 px-2 text-[11px] font-medium text-[#8B5E34] transition hover:bg-[#D4A373]/35 dark:text-[#E8C8A0]"
                          >
                            <Lamp className="h-3 w-3" />
                            点灯
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
              {/* Incoming Join Requests Bar (visible to approved members inside private room) */}
              {roomId !== 'lobby' && accessStatus === 'approved' && joinRequests.length > 0 && (
                <div className="mt-3 space-y-2 rounded-xl border border-[#D4A373]/40 bg-[#D4A373]/10 p-3 dark:bg-[#D4A373]/12">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#8B5E34] dark:text-[#E8C8A0]">
                    <UserPlus className="h-3.5 w-3.5 text-[#D4A373]" />
                    <span>入房请求（{joinRequests.length}）</span>
                  </div>
                  <div className="space-y-2">
                    {joinRequests.map((req) => {
                      const busy = respondingUserId === req.userId;
                      return (
                        <div
                          key={req.id}
                          className="flex flex-col gap-2 rounded-lg bg-white/85 px-3 py-2 dark:bg-[#0D1B2A]/75 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 items-center gap-2.5">
                            <span
                              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold text-[#0D1B2A]"
                              style={{ backgroundColor: req.avatarColor || '#D4A373' }}
                            >
                              {req.name.slice(0, 1)}
                            </span>
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-[#1B263B] dark:text-[#F4F1EA]">
                                {req.name}
                                {req.major && (
                                  <span className="ml-1.5 font-normal text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                                    · {req.major}
                                  </span>
                                )}
                              </p>
                              {req.message && (
                                <p className="truncate text-[11px] text-[#1B263B]/65 dark:text-[#F4F1EA]/65">
                                  留言：{req.message}
                                </p>
                              )}
                            </div>
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRespondJoinRequest(req.userId, 'approve')}
                              className="flex min-h-[32px] items-center gap-1 rounded-lg bg-[#606C38] px-3 text-xs font-medium text-[#F4F1EA] transition hover:bg-[#505b2e] disabled:opacity-50 whitespace-nowrap"
                            >
                              <Check className="h-3 w-3" />
                              同意
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleRespondJoinRequest(req.userId, 'reject')}
                              className="flex min-h-[32px] items-center gap-1 rounded-lg border border-[#1B263B]/15 px-2.5 text-xs font-medium text-[#1B263B]/75 transition hover:border-[#B55442] hover:text-[#B55442] disabled:opacity-50 dark:border-[#F4F1EA]/15 dark:text-[#F4F1EA]/75 whitespace-nowrap"
                            >
                              <X className="h-3 w-3" />
                              拒绝
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {roomId !== 'lobby' && (!accessChecked || accessStatus !== 'approved') ? (
              <div className="flex flex-1 flex-col items-center justify-center px-6 py-10 text-center">
                {!accessChecked ? (
                  <div className="space-y-3">
                    <Clock className="mx-auto h-8 w-8 animate-spin text-[#D4A373]" />
                    <p className="text-sm font-medium text-[#1B263B] dark:text-[#F4F1EA]">
                      正在检查房间 #{roomId} 状态…
                    </p>
                  </div>
                ) : accessStatus === 'pending' ? (
                  <div className="w-full max-w-sm space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D4A373]/18 text-[#D4A373]">
                      <Clock className="h-6 w-6 animate-pulse" />
                    </div>
                    <div>
                      <h3 className="font-display text-2xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                        等待房内成员确认
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#1B263B]/65 dark:text-[#F4F1EA]/65">
                        已向房间 <span className="font-mono-tab font-semibold">#{roomId}</span> 内的{' '}
                        <span className="font-mono-tab font-semibold">{roomOnlineCount}</span> 位在线同学发送入房请求，对方点击「同意」后将自动进入。
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleCancelJoinAndBack}
                      className="inline-flex min-h-[42px] items-center justify-center gap-1.5 rounded-xl border border-[#1B263B]/15 px-4 text-xs font-medium text-[#1B263B] transition hover:border-[#D4A373] dark:border-[#F4F1EA]/15 dark:text-[#F4F1EA]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                      取消请求并返回大厅
                    </button>
                  </div>
                ) : (
                  <form onSubmit={handleRequestJoin} className="w-full max-w-sm space-y-4">
                    <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#D4A373]/18 text-[#D4A373]">
                      <ShieldCheck className="h-6 w-6" />
                    </div>
                    <div>
                      <h3 className="font-display text-2xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                        {accessStatus === 'rejected'
                          ? '入房请求未通过'
                          : `房间 #${roomId} 已有同学在自习`}
                      </h3>
                      <p className="mt-1.5 text-xs leading-relaxed text-[#1B263B]/65 dark:text-[#F4F1EA]/65">
                        {accessStatus === 'rejected'
                          ? '房内成员暂未通过你的申请。你可以附上备注重新发送请求，或返回公共自习大厅。'
                          : `当前房内有 ${roomOnlineCount} 人在线。为防止陌生人打扰，需向房内同学发送入房请求并获同意后方可查看聊天与加入。`}
                      </p>
                    </div>
                    <input
                      type="text"
                      maxLength={60}
                      value={joinNote}
                      onChange={(e) => setJoinNote(e.target.value)}
                      placeholder="附上一句招呼（选填，如：我是302室友）"
                      className="min-h-[42px] w-full rounded-xl border border-[#1B263B]/14 bg-[#F4F1EA]/65 px-3.5 text-xs text-[#1B263B] placeholder:text-[#1B263B]/40 focus:border-[#D4A373] focus:outline-none dark:border-[#F4F1EA]/15 dark:bg-[#0D1B2A]/65 dark:text-[#F4F1EA] dark:placeholder:text-[#F4F1EA]/40"
                    />
                    <div className="flex items-center justify-center gap-2.5">
                      <button
                        type="submit"
                        disabled={requestingJoin}
                        className="flex min-h-[42px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#D4A373] px-4 text-xs font-semibold text-[#0D1B2A] transition hover:bg-[#dfb285] disabled:opacity-50"
                      >
                        <UserPlus className="h-3.5 w-3.5" />
                        {requestingJoin
                          ? '发送中…'
                          : accessStatus === 'rejected'
                            ? '重新发送请求'
                            : '发送入房请求'}
                      </button>
                      <button
                        type="button"
                        onClick={() => onChangeRoom('lobby')}
                        className="flex min-h-[42px] items-center justify-center gap-1 rounded-xl border border-[#1B263B]/15 px-3.5 text-xs font-medium text-[#1B263B] transition hover:border-[#D4A373] dark:border-[#F4F1EA]/15 dark:text-[#F4F1EA]"
                      >
                        返回大厅
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ) : (
            <>
            {/* Message Bubbles Stream */}
            <div className="oasis-scroll flex-1 space-y-3 overflow-y-auto px-4 py-4 sm:px-5">
              {allMessages.length === 0 ? (
                <div className="flex h-full flex-col items-center justify-center text-center px-6">
                  <p className="font-display text-xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                    安静的自习室等待第一句问候
                  </p>
                  <p className="mt-2 max-w-sm text-xs leading-relaxed text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                    这里没有任何预设假消息或 AI 陪聊。发一句今天的学习目标，或把房间链接分享给同学一起打卡吧。
                  </p>
                </div>
              ) : (
                allMessages.map((msg) => {
                  const isMine = msg.senderId === profile.userId;
                  const readByOthers = msg.readBy.some((uid) => uid !== msg.senderId);
                  const reactionEntries = Object.entries(msg.reactions || {}).filter(
                    ([, users]) => users.length > 0
                  );
                  const showActions = activeActionMsgId === msg.id;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      {!isMine && (
                        <span className="mb-1 ml-1 text-[11px] font-medium text-[#1B263B]/60 dark:text-[#F4F1EA]/60">
                          {msg.senderName}
                        </span>
                      )}

                      <div className="group relative max-w-[84%] sm:max-w-[74%]">
                        <div
                          onClick={() =>
                            !msg.pending &&
                            setActiveActionMsgId(showActions ? null : msg.id)
                          }
                          className={`cursor-pointer rounded-2xl px-3.5 py-2.5 text-sm leading-relaxed transition ${
                            isMine
                              ? 'rounded-br-sm bg-[#1B263B] text-[#F4F1EA] dark:bg-[#D4A373] dark:text-[#0D1B2A]'
                              : 'rounded-bl-sm bg-[#F4F1EA] text-[#1B263B] dark:bg-[#0D1B2A]/80 dark:text-[#F4F1EA]'
                          }`}
                        >
                          {/* Quoted Reply Reference */}
                          {msg.replyTo && (
                            <div
                              className={`mb-2 rounded-lg px-2.5 py-1.5 text-xs ${
                                isMine
                                  ? 'bg-white/10 text-[#F4F1EA]/85 dark:bg-[#0D1B2A]/15 dark:text-[#0D1B2A]/85'
                                  : 'bg-[#1B263B]/6 text-[#1B263B]/75 dark:bg-[#F4F1EA]/8 dark:text-[#F4F1EA]/75'
                              }`}
                            >
                              <span className="font-semibold">{msg.replyTo.senderName}：</span>
                              <span className="line-clamp-1">{msg.replyTo.text}</span>
                            </div>
                          )}

                          <p className="whitespace-pre-wrap break-words">{msg.text}</p>

                          {/* Timestamp + WhatsApp-style Optimistic Delivery / Read Receipt */}
                          <div
                            className={`mt-1 flex items-center justify-end gap-1 text-[10px] font-mono-tab ${
                              isMine
                                ? 'text-[#F4F1EA]/65 dark:text-[#0D1B2A]/70'
                                : 'text-[#1B263B]/45 dark:text-[#F4F1EA]/45'
                            }`}
                          >
                            <span>{formatTime(msg.createdAt)}</span>
                            {isMine && (
                              <span
                                title={
                                  msg.failed
                                    ? '发送失败'
                                    : msg.pending
                                      ? '发送中'
                                      : readByOthers
                                        ? '队友已读'
                                        : '已送达'
                                }
                              >
                                {msg.failed ? (
                                  <span className="text-red-400">!</span>
                                ) : msg.pending ? (
                                  <Clock className="h-3 w-3 opacity-75" />
                                ) : readByOthers ? (
                                  <CheckCheck className="h-3.5 w-3.5 text-sky-400 dark:text-[#0D5B8C]" />
                                ) : (
                                  <Check className="h-3 w-3" />
                                )}
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Emoji Reactions Strip */}
                        {reactionEntries.length > 0 && (
                          <div
                            className={`mt-1 flex flex-wrap gap-1 ${
                              isMine ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            {reactionEntries.map(([emoji, users]) => {
                              const reacted = users.includes(profile.userId);
                              return (
                                <button
                                  key={emoji}
                                  type="button"
                                  onClick={() => handleReact(msg.id, emoji)}
                                  className={`flex items-center gap-1 rounded-lg px-2 py-0.5 text-xs transition ${
                                    reacted
                                      ? 'bg-[#D4A373]/25 text-[#1B263B] dark:text-[#F4F1EA]'
                                      : 'bg-[#1B263B]/6 text-[#1B263B]/75 hover:bg-[#1B263B]/12 dark:bg-[#0D1B2A]/60 dark:text-[#F4F1EA]/80'
                                  }`}
                                >
                                  <span>{emoji}</span>
                                  <span className="font-mono-tab text-[11px]">{users.length}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}

                        {/* Tap-to-React & Reply Action Bar */}
                        {showActions && (
                          <div
                            className={`mt-1.5 flex items-center gap-1 rounded-xl border border-[#1B263B]/12 bg-white px-2 py-1 shadow-md dark:border-[#F4F1EA]/15 dark:bg-[#0D1B2A] ${
                              isMine ? 'justify-end' : 'justify-start'
                            }`}
                          >
                            {REACTION_EMOJIS.map((em) => (
                              <button
                                key={em}
                                type="button"
                                onClick={() => handleReact(msg.id, em)}
                                className="flex h-8 w-8 items-center justify-center rounded-lg text-sm transition hover:bg-[#1B263B]/8 dark:hover:bg-[#F4F1EA]/10"
                              >
                                {em}
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => {
                                setReplyTarget({
                                  id: msg.id,
                                  senderName: msg.senderName,
                                  text: msg.text.slice(0, 90),
                                });
                                setActiveActionMsgId(null);
                              }}
                              className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[#1B263B] hover:bg-[#1B263B]/8 dark:text-[#F4F1EA] dark:hover:bg-[#F4F1EA]/10"
                            >
                              <Reply className="h-3.5 w-3.5" />
                              引用
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Reply Quote Banner + Composer Input */}
            <div className="border-t border-[#1B263B]/10 p-3 dark:border-[#F4F1EA]/10 sm:p-4">
              {replyTarget && (
                <div className="mb-2 flex items-center justify-between gap-2 rounded-lg bg-[#F4F1EA] px-3 py-1.5 text-xs text-[#1B263B]/80 dark:bg-[#0D1B2A]/75 dark:text-[#F4F1EA]/80">
                  <span className="truncate">
                    回复 <strong>{replyTarget.senderName}</strong>：{replyTarget.text}
                  </span>
                  <button
                    type="button"
                    onClick={() => setReplyTarget(null)}
                    aria-label="取消引用"
                    className="shrink-0 p-0.5 opacity-60 hover:opacity-100"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <form onSubmit={handleSendMessage} className="flex items-center gap-2">
                <input
                  type="text"
                  value={draftText}
                  onChange={(e) => handleDraftChange(e.target.value)}
                  maxLength={500}
                  placeholder="写下你的学习目标或鼓励（点击消息可引用/回应）…"
                  className="min-h-[44px] min-w-0 flex-1 rounded-xl border border-[#1B263B]/14 bg-[#F4F1EA]/65 px-3.5 text-sm text-[#1B263B] placeholder:text-[#1B263B]/40 focus:border-[#D4A373] focus:outline-none dark:border-[#F4F1EA]/14 dark:bg-[#0D1B2A]/65 dark:text-[#F4F1EA] dark:placeholder:text-[#F4F1EA]/40"
                />
                <button
                  type="submit"
                  disabled={!draftText.trim()}
                  aria-label="发送消息"
                  className="flex h-[44px] shrink-0 items-center gap-1.5 rounded-xl bg-[#1B263B] px-4 text-sm font-medium text-[#F4F1EA] transition hover:bg-[#253552] disabled:opacity-40 dark:bg-[#D4A373] dark:text-[#0D1B2A] dark:hover:bg-[#dfb285] whitespace-nowrap"
                >
                  <Send className="h-4 w-4" />
                  <span className="hidden sm:inline">发送</span>
                </button>
              </form>
            </div>
            </>
            )}
          </div>
        </div>
      ) : (
        /* 100% Real Anonymous Treehole */
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Drop a Real Anonymous Note */}
          <form
            onSubmit={handleSubmitTreehole}
            className="space-y-4 rounded-2xl border border-[#1B263B]/10 bg-white/75 p-5 dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/70 lg:col-span-5 lg:self-start"
          >
            <div>
              <h2 className="font-display text-2xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                投递匿名烦恼
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-[#1B263B]/60 dark:text-[#F4F1EA]/60">
                完全匿名，仅展示心情与正文。其他真实同学打捞后会为你写下鼓励或送上一句安慰金句。
              </p>
            </div>

            <div className="flex flex-wrap gap-1.5">
              {TREEHOLE_MOODS.map((mood) => (
                <button
                  key={mood}
                  type="button"
                  onClick={() => setNewPostMood(mood)}
                  className={`min-h-[34px] rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                    newPostMood === mood
                      ? 'bg-[#1B263B] text-[#F4F1EA] dark:bg-[#D4A373] dark:text-[#0D1B2A]'
                      : 'bg-[#1B263B]/6 text-[#1B263B]/75 hover:bg-[#1B263B]/12 dark:bg-[#0D1B2A]/55 dark:text-[#F4F1EA]/75'
                  }`}
                >
                  {mood}
                </button>
              ))}
            </div>

            <textarea
              rows={5}
              maxLength={480}
              value={newPostText}
              onChange={(e) => setNewPostText(e.target.value)}
              placeholder="把此刻压在心头的话写在这里，不必强装坚强…"
              className="w-full resize-none rounded-xl border border-[#1B263B]/14 bg-[#F4F1EA]/60 p-3.5 text-sm leading-relaxed text-[#1B263B] placeholder:text-[#1B263B]/40 focus:border-[#D4A373] focus:outline-none dark:border-[#F4F1EA]/14 dark:bg-[#0D1B2A]/60 dark:text-[#F4F1EA] dark:placeholder:text-[#F4F1EA]/40"
            />

            <div className="flex items-center justify-between">
              <span className="font-mono-tab text-xs text-[#1B263B]/45 dark:text-[#F4F1EA]/45">
                {newPostText.length} / 480
              </span>
              <button
                type="submit"
                disabled={!newPostText.trim() || postingTreehole}
                className="min-h-[42px] rounded-xl bg-[#D4A373] px-5 text-xs font-semibold text-[#0D1B2A] transition hover:bg-[#dfb285] disabled:opacity-45"
              >
                {postingTreehole ? '投递中…' : '匿名投入树洞'}
              </button>
            </div>
          </form>

          {/* Right: Browse Real Posts or My Treehole */}
          <div className="space-y-4 lg:col-span-7">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1 rounded-lg bg-[#1B263B]/6 p-1 dark:bg-[#1B263B]">
                <button
                  type="button"
                  onClick={() => setTreeholeView('square')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    treeholeView === 'square'
                      ? 'bg-white text-[#1B263B] shadow-sm dark:bg-[#0D1B2A] dark:text-[#F4F1EA]'
                      : 'text-[#1B263B]/65 dark:text-[#F4F1EA]/65'
                  }`}
                >
                  打捞广场 ({treeholePosts.length})
                </button>
                <button
                  type="button"
                  onClick={() => setTreeholeView('mine')}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition ${
                    treeholeView === 'mine'
                      ? 'bg-white text-[#1B263B] shadow-sm dark:bg-[#0D1B2A] dark:text-[#F4F1EA]'
                      : 'text-[#1B263B]/65 dark:text-[#F4F1EA]/65'
                  }`}
                >
                  我的树洞 ({treeholePosts.filter((p) => p.authorId === profile.userId).length})
                </button>
              </div>

              <button
                type="button"
                onClick={fetchTreehole}
                className="flex min-h-[36px] items-center gap-1 text-xs text-[#1B263B]/60 hover:text-[#1B263B] dark:text-[#F4F1EA]/65 dark:hover:text-[#F4F1EA]"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${treeholeLoading ? 'animate-spin' : ''}`} />
                刷新
              </button>
            </div>

            {visibleTreeholePosts.length === 0 ? (
              <div className="rounded-2xl border border-[#1B263B]/10 bg-white/60 p-10 text-center dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/45">
                <p className="font-display text-xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                  {treeholeView === 'mine' ? '你还没有投递过树洞' : '树洞此刻还空着'}
                </p>
                <p className="mt-2 text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                  我们拒绝填充虚假烦恼。这里出现的每一张纸条，都来自真实在线的同学。
                </p>
              </div>
            ) : (
              <div className="space-y-4">
                {visibleTreeholePosts.map((post) => {
                  const isReplying = replyingPostId === post.id;
                  return (
                    <article
                      key={post.id}
                      className="rounded-2xl border border-[#1B263B]/10 bg-white/80 p-5 dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/70"
                    >
                      <div className="flex items-center justify-between text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                        <span>
                          {post.mood} · {post.authorId === profile.userId ? '我的匿名纸条' : '匿名同学'}
                        </span>
                        <span className="font-mono-tab">{formatTime(post.createdAt)}</span>
                      </div>

                      <p className="mt-3 whitespace-pre-wrap text-sm leading-relaxed text-[#1B263B] dark:text-[#F4F1EA]">
                        {post.text}
                      </p>

                      {/* Existing Real Replies */}
                      {post.replies.length > 0 && (
                        <div className="mt-4 space-y-2.5 border-t border-[#1B263B]/10 pt-3.5 dark:border-[#F4F1EA]/12">
                          {post.replies.map((r) => (
                            <div
                              key={r.id}
                              className="rounded-xl bg-[#F4F1EA]/80 p-3 text-xs leading-relaxed dark:bg-[#0D1B2A]/60"
                            >
                              <p className="text-[#1B263B] dark:text-[#F4F1EA]">{r.text}</p>
                              <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                                <span>
                                  来自 {r.authorName}
                                  {r.verseRef ? ` · ${r.verseRef}` : ''}
                                </span>
                                <span className="font-mono-tab">{formatTime(r.createdAt)}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Reply Composer with Comfort Verse Picker */}
                      {!isReplying ? (
                        <div className="mt-4">
                          <button
                            type="button"
                            onClick={() => {
                              setReplyingPostId(post.id);
                              setReplyPostText('');
                              setReplyVerseRef('');
                              setShowVersePicker(false);
                            }}
                            className="text-xs font-medium text-[#D4A373] hover:underline"
                          >
                            写下回信 / 赠予安慰金句
                          </button>
                        </div>
                      ) : (
                        <div className="mt-4 space-y-2.5 border-t border-[#1B263B]/10 pt-3.5 dark:border-[#F4F1EA]/12">
                          <textarea
                            rows={2}
                            maxLength={380}
                            value={replyPostText}
                            onChange={(e) => setReplyPostText(e.target.value)}
                            placeholder="写一句真诚的鼓励，或点下方挑选一句温暖金句…"
                            className="w-full resize-none rounded-xl border border-[#1B263B]/14 bg-[#F4F1EA]/60 p-2.5 text-xs text-[#1B263B] focus:border-[#D4A373] focus:outline-none dark:border-[#F4F1EA]/14 dark:bg-[#0D1B2A]/60 dark:text-[#F4F1EA]"
                          />

                          {showVersePicker && (
                            <div className="oasis-scroll grid max-h-44 grid-cols-1 gap-1.5 overflow-y-auto rounded-xl border border-[#1B263B]/10 bg-[#F4F1EA] p-2 dark:border-[#F4F1EA]/10 dark:bg-[#0D1B2A]">
                              {comfortVerses.map((v) => (
                                <button
                                  key={v.id}
                                  type="button"
                                  onClick={() => {
                                    setReplyPostText(`「${v.text}」`);
                                    setReplyVerseRef(v.ref);
                                    setShowVersePicker(false);
                                  }}
                                  className="rounded-lg p-2 text-left text-xs transition hover:bg-white dark:hover:bg-[#1B263B]"
                                >
                                  <span className="font-medium text-[#D4A373]">{v.tag} · {v.ref}</span>
                                  <p className="mt-0.5 text-[#1B263B]/85 dark:text-[#F4F1EA]/85">{v.text}</p>
                                </button>
                              ))}
                            </div>
                          )}

                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <button
                              type="button"
                              onClick={() => setShowVersePicker((s) => !s)}
                              className="flex items-center gap-1 text-xs font-medium text-[#606C38] dark:text-[#B4C67E]"
                            >
                              <BookMarked className="h-3.5 w-3.5" />
                              {showVersePicker ? '收起金句库' : '挑选安慰金句'}
                            </button>

                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => setReplyingPostId(null)}
                                className="rounded-lg px-3 py-1.5 text-xs text-[#1B263B]/60 hover:text-[#1B263B] dark:text-[#F4F1EA]/65"
                              >
                                取消
                              </button>
                              <button
                                type="button"
                                disabled={!replyPostText.trim()}
                                onClick={() => handleSubmitTreeholeReply(post.id)}
                                className="rounded-lg bg-[#1B263B] px-3.5 py-1.5 text-xs font-semibold text-[#F4F1EA] disabled:opacity-40 dark:bg-[#D4A373] dark:text-[#0D1B2A]"
                              >
                                送出祝福
                              </button>
                            </div>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Edit Profile Modal */}
      {editingProfile && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1B2A]/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSaveProfile}
            className="w-full max-w-sm space-y-4 rounded-2xl border border-[#1B263B]/15 bg-[#F4F1EA] p-6 shadow-2xl dark:border-[#F4F1EA]/15 dark:bg-[#1B263B]"
          >
            <h3 className="font-display text-2xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
              修改自习名片
            </h3>
            <div className="space-y-3">
              <div>
                <label className="text-xs font-medium text-[#1B263B]/70 dark:text-[#F4F1EA]/70">
                  真人昵称
                </label>
                <input
                  type="text"
                  maxLength={20}
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#1B263B]/15 bg-white px-3 text-sm text-[#1B263B] focus:border-[#D4A373] focus:outline-none dark:border-[#F4F1EA]/15 dark:bg-[#0D1B2A] dark:text-[#F4F1EA]"
                />
              </div>
              <div>
                <label className="text-xs font-medium text-[#1B263B]/70 dark:text-[#F4F1EA]/70">
                  专业 / 状态签名
                </label>
                <input
                  type="text"
                  maxLength={28}
                  placeholder="如：计算机大三 · 冲刺考研"
                  value={draftMajor}
                  onChange={(e) => setDraftMajor(e.target.value)}
                  className="mt-1 min-h-[42px] w-full rounded-xl border border-[#1B263B]/15 bg-white px-3 text-sm text-[#1B263B] focus:border-[#D4A373] focus:outline-none dark:border-[#F4F1EA]/15 dark:bg-[#0D1B2A] dark:text-[#F4F1EA]"
                />
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingProfile(false)}
                className="min-h-[40px] rounded-xl px-4 text-xs font-medium text-[#1B263B]/65 dark:text-[#F4F1EA]/65"
              >
                取消
              </button>
              <button
                type="submit"
                className="min-h-[40px] rounded-xl bg-[#D4A373] px-5 text-xs font-semibold text-[#0D1B2A]"
              >
                保存
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
