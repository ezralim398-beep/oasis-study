export type TabId = 'focus' | 'wisdom' | 'journal' | 'community' | 'codex';

export type ParticleTheme =
  | 'sand'
  | 'wheat'
  | 'godrays'
  | 'stars'
  | 'oasis'
  | 'mist'
  | 'lanterns'
  | 'petals'
  | 'lighthouse'
  | 'twilight'
  | 'dustmotes'
  | 'cosmos';

export type MapVolumeId = 'cities' | 'stories' | 'apostles';

export interface MapVolumeMeta {
  id: MapVolumeId;
  order: string;
  title: string;
  shortTitle: string;
  subtitle: string;
  range: [number, number];
}

export interface MapLevel {
  id: number;
  volume: MapVolumeId;
  volumeTitle: string;
  code: string;
  sourceBook: string;
  title: string;
  subtitle: string;
  era: string;
  region: string;
  focusTheme: string;
  imageUrl: string;
  imageFilter: string;
  tintOverlay: string;
  fallbackGradient: string;
  particleTheme: ParticleTheme;
  stoneCostPerStep: number;
  inspirationCostPerStep: number;
  history: string;
  psychology: string;
  scripture: {
    text: string;
    ref: string;
  };
  keyTakeaway: string;
}

export interface RestoreMapResult {
  ok: boolean;
  cleared?: boolean;
  unlockedNext?: MapLevel | null;
}

export interface WisdomChoiceOption {
  label: string;
  shortHint: string;
  delta: {
    principle: number;
    empathy: number;
    wisdom: number;
  };
  outcome: string;
  psychologyNote: string;
  verse: string;
  verseRef: string;
}

export interface WisdomCard {
  id: string;
  category: string;
  title: string;
  scenario: string;
  left: WisdomChoiceOption;
  right: WisdomChoiceOption;
}

export interface ComfortVerse {
  id: string;
  tag: string;
  text: string;
  ref: string;
}

export interface DailyQuote {
  id: number;
  title: string;
  quote: string;
  ref: string;
  modernNote: string;
}

export interface UserProfile {
  userId: string;
  name: string;
  major: string;
  avatarColor: string;
}

export interface MemberPresence {
  userId: string;
  name: string;
  major: string;
  avatarColor: string;
  lastSeen: number;
  typingUntil: number;
  focusStatus: string;
  focusRemainingSec: number | null;
  focusActive: boolean;
  isOnline: boolean;
  isTyping: boolean;
}

export interface ReplyPreview {
  id: string;
  senderName: string;
  text: string;
}

export interface ChatMessage {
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
  pending?: boolean;
  failed?: boolean;
}

export interface NudgeEvent {
  id: string;
  room: string;
  fromId: string;
  fromName: string;
  toId: string;
  toName: string;
  createdAt: number;
}

export type RoomAccessStatus = 'approved' | 'required' | 'pending' | 'rejected';

export interface JoinRequest {
  id: string;
  userId: string;
  name: string;
  major: string;
  avatarColor: string;
  message?: string;
  createdAt: number;
}

export interface RoomSnapshot {
  room: string;
  serverTime: number;
  version: number;
  onlineCount: number;
  accessStatus: RoomAccessStatus;
  members: MemberPresence[];
  messages: ChatMessage[];
  nudges: NudgeEvent[];
  joinRequests: JoinRequest[];
}

export interface TreeholeReply {
  id: string;
  authorName: string;
  text: string;
  verseRef?: string;
  createdAt: number;
}

export interface TreeholePost {
  id: string;
  authorId: string;
  mood: string;
  text: string;
  createdAt: number;
  replies: TreeholeReply[];
}

export interface ExplorerProgress {
  stone: number;
  inspiration: number;
  totalFocusMinutes: number;
  completedSessions: number;
  currentMapId: number;
  mapRestoration: Record<number, number>; // 0..100
  unlockedMapIds: number[]; // Auto-unlocked sequentially as previous level hits 100%
  wisdomCount: number;
  medals?: string[];
  stats: {
    principle: number;
    empathy: number;
    wisdom: number;
  };
}

export type JournalMoodId = 'grateful' | 'peaceful' | 'anxious' | 'hopeful' | 'lost';

export interface JournalPrompt {
  id: string;
  mood: JournalMoodId;
  theme: string;
  verse: string;
  ref: string;
  question: string;
  warmReply: string;
}

export interface JournalEntry {
  dateKey: string; // YYYY-MM-DD
  mood: JournalMoodId;
  promptId: string;
  verse: string;
  verseRef: string;
  question: string;
  content: string;
  gratitudeLine?: string;
  mapId: number;
  mapTitle: string;
  mapDay: number;
  createdAt: number;
  updatedAt: number;
  rewarded: boolean;
}
