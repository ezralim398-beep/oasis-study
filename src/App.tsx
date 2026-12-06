import { useCallback, useEffect, useState } from 'react';
import {
  Compass,
  Scale,
  BookHeart,
  Users,
  BookOpen,
  Sun,
  Moon,
  Settings,
  Lamp,
  X,
  WifiOff,
} from 'lucide-react';
import { FocusModule } from './components/FocusModule';
import { WisdomModule } from './components/WisdomModule';
import { JournalModule } from './components/JournalModule';
import { CommunityModule } from './components/CommunityModule';
import { CodexModule } from './components/CodexModule';
import { PWAInstallButton } from './components/PWAInstallButton';
import { SettingsModal } from './components/SettingsModal';
import { useOnlineStatus } from './hooks/usePWA';
import { useDailyScripture } from './hooks/useDailyScripture';
import { MAP_TOTAL_COUNT, mapLevels } from './data/mapsData';
import {
  STORAGE_LOCALE_KEY,
  UI_DICT,
  loadInitialLocale,
  type UiLocale,
} from './i18n/uiDictionary';
import type { ExplorerProgress, MapLevel, RestoreMapResult, TabId, UserProfile } from './types';
import { audioEngine } from './utils/audioEngine';

const STORAGE_PROGRESS_KEY = 'oasis_stone_progress_v1';
const STORAGE_PROFILE_KEY = 'oasis_stone_profile_v1';
const STORAGE_THEME_KEY = 'oasis_stone_theme_v1';

const AVATAR_COLORS = ['#D4A373', '#C9B18C', '#A3B18A', '#8DA9C4', '#DDB892', '#B7B7A4'];

const DEFAULT_PROGRESS: ExplorerProgress = {
  stone: 25,
  inspiration: 12,
  totalFocusMinutes: 0,
  completedSessions: 0,
  currentMapId: 1,
  mapRestoration: { 1: 25 },
  unlockedMapIds: [1],
  wisdomCount: 0,
  stats: {
    principle: 50,
    empathy: 50,
    wisdom: 50,
  },
};

function normalizeUnlockedMapIds(
  rawUnlocked: unknown,
  restoration: Record<number, number>
): number[] {
  const unlocked = new Set<number>([1]);
  if (Array.isArray(rawUnlocked)) {
    for (const id of rawUnlocked) {
      if (typeof id === 'number' && id >= 1 && id <= MAP_TOTAL_COUNT) {
        unlocked.add(id);
      }
    }
  }
  for (const [key, pct] of Object.entries(restoration)) {
    const id = Number(key);
    if (!Number.isFinite(id) || id < 1 || id > MAP_TOTAL_COUNT) continue;
    if (typeof pct === 'number' && pct > 0) {
      unlocked.add(id);
    }
    if (typeof pct === 'number' && pct >= 100 && id + 1 <= MAP_TOTAL_COUNT) {
      unlocked.add(id + 1);
    }
  }
  return Array.from(unlocked).sort((a, b) => a - b);
}

function loadProgress(): ExplorerProgress {
  try {
    const raw = localStorage.getItem(STORAGE_PROGRESS_KEY);
    if (!raw) return DEFAULT_PROGRESS;
    const parsed = JSON.parse(raw) as Partial<ExplorerProgress>;
    const mapRestoration = { 1: 25, ...(parsed.mapRestoration || {}) };
    const unlockedMapIds = normalizeUnlockedMapIds(parsed.unlockedMapIds, mapRestoration);
    const candidateMapId =
      typeof parsed.currentMapId === 'number' && unlockedMapIds.includes(parsed.currentMapId)
        ? parsed.currentMapId
        : unlockedMapIds[unlockedMapIds.length - 1] ?? 1;
    return {
      ...DEFAULT_PROGRESS,
      ...parsed,
      currentMapId: candidateMapId,
      mapRestoration,
      unlockedMapIds,
      stats: { ...DEFAULT_PROGRESS.stats, ...(parsed.stats || {}) },
    };
  } catch {
    return DEFAULT_PROGRESS;
  }
}

function loadProfile(): UserProfile {
  try {
    const raw = localStorage.getItem(STORAGE_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as UserProfile;
      if (parsed.userId && parsed.name) return parsed;
    }
  } catch {
    // Fallback to generating fresh identity
  }
  const num = Math.floor(1000 + Math.random() * 9000);
  const fresh: UserProfile = {
    userId: `u_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    name: `探索者#${num}`,
    major: '',
    avatarColor: AVATAR_COLORS[num % AVATAR_COLORS.length],
  };
  try {
    localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(fresh));
  } catch {
    // Ignore
  }
  return fresh;
}

function getInitialRoom(): string {
  if (typeof window === 'undefined') return 'lobby';
  const params = new URLSearchParams(window.location.search);
  const r = params.get('room')?.trim().toLowerCase();
  if (r && /^[a-z0-9_-]{1,16}$/.test(r)) return r;
  return 'lobby';
}

function getInitialDark(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const saved = localStorage.getItem(STORAGE_THEME_KEY);
    if (saved === 'dark') return true;
    if (saved === 'light') return false;
  } catch {
    // Ignore
  }
  return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
}

const NAV_ITEMS: { id: TabId; icon: typeof Compass }[] = [
  { id: 'focus', icon: Compass },
  { id: 'wisdom', icon: Scale },
  { id: 'journal', icon: BookHeart },
  { id: 'community', icon: Users },
  { id: 'codex', icon: BookOpen },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>(() => {
    if (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('room')) {
      return 'community';
    }
    return 'focus';
  });
  const [locale, setLocale] = useState<UiLocale>(loadInitialLocale);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [isDark, setIsDark] = useState<boolean>(getInitialDark);
  const [progress, setProgress] = useState<ExplorerProgress>(loadProgress);
  const [profile, setProfile] = useState<UserProfile>(loadProfile);
  const [roomId, setRoomId] = useState<string>(getInitialRoom);
  const [codexMapId, setCodexMapId] = useState<number | null>(null);
  const [nudgeBanner, setNudgeBanner] = useState<string | null>(null);
  const [focusState, setFocusState] = useState<{
    active: boolean;
    remainingSec: number | null;
    label: string;
  }>({
    active: false,
    remainingSec: null,
    label: '探索 · 耶路撒冷城门修复',
  });

  const isOnline = useOnlineStatus();
  const dailyScripture = useDailyScripture();
  const t = UI_DICT[locale];

  // Persist UI locale & sync <html lang>
  useEffect(() => {
    document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN';
    try {
      localStorage.setItem(STORAGE_LOCALE_KEY, locale);
    } catch {
      // Ignore
    }
  }, [locale]);

  // Sync Tailwind v4 .dark class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // Ignore
    }
  }, [isDark]);

  // Persist explorer progress
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROGRESS_KEY, JSON.stringify(progress));
    } catch {
      // Ignore
    }
  }, [progress]);

  // Persist user profile
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
    } catch {
      // Ignore
    }
  }, [profile]);

  // Update URL query param cleanly when changing room
  const handleChangeRoom = useCallback((nextRoom: string) => {
    setRoomId(nextRoom);
    try {
      const url = new URL(window.location.href);
      if (nextRoom === 'lobby') url.searchParams.delete('room');
      else url.searchParams.set('room', nextRoom);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore inside sandboxed iframes
    }
  }, []);

  const handleUpdateProfile = useCallback((patch: Partial<UserProfile>) => {
    setProfile((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleSelectMap = useCallback((mapId: number) => {
    setProgress((prev) => {
      if (!prev.unlockedMapIds.includes(mapId)) return prev;
      return { ...prev, currentMapId: mapId };
    });
  }, []);

  const handleRestoreMap = useCallback(
    (map: MapLevel): RestoreMapResult => {
      const isUnlocked = progress.unlockedMapIds.includes(map.id);
      const current = progress.mapRestoration[map.id] ?? (map.id === 1 ? 25 : 0);
      if (
        !isUnlocked ||
        current >= 100 ||
        progress.stone < map.stoneCostPerStep ||
        progress.inspiration < map.inspirationCostPerStep
      ) {
        return { ok: false };
      }
      const nextPct = Math.min(100, current + 25);
      const cleared = nextPct >= 100;
      const nextId = map.id + 1;
      const shouldUnlockNext =
        cleared && nextId <= MAP_TOTAL_COUNT && !progress.unlockedMapIds.includes(nextId);
      const unlockedNext = shouldUnlockNext
        ? mapLevels.find((m) => m.id === nextId) ?? null
        : null;

      setProgress((prev) => {
        if (!prev.unlockedMapIds.includes(map.id)) return prev;
        const cur = prev.mapRestoration[map.id] ?? (map.id === 1 ? 25 : 0);
        if (
          cur >= 100 ||
          prev.stone < map.stoneCostPerStep ||
          prev.inspiration < map.inspirationCostPerStep
        ) {
          return prev;
        }
        const updatedPct = Math.min(100, cur + 25);
        const nextUnlocked =
          updatedPct >= 100 && nextId <= MAP_TOTAL_COUNT && !prev.unlockedMapIds.includes(nextId)
            ? [...prev.unlockedMapIds, nextId].sort((a, b) => a - b)
            : prev.unlockedMapIds;
        return {
          ...prev,
          stone: prev.stone - map.stoneCostPerStep,
          inspiration: prev.inspiration - map.inspirationCostPerStep,
          mapRestoration: {
            ...prev.mapRestoration,
            [map.id]: updatedPct,
          },
          unlockedMapIds: nextUnlocked,
        };
      });
      return { ok: true, cleared, unlockedNext };
    },
    [progress.unlockedMapIds, progress.mapRestoration, progress.stone, progress.inspiration]
  );

  const handleCompleteFocus = useCallback(
    (minutes: number, stoneEarned: number, inspirationEarned: number) => {
      setProgress((prev) => ({
        ...prev,
        stone: prev.stone + stoneEarned,
        inspiration: prev.inspiration + inspirationEarned,
        totalFocusMinutes: prev.totalFocusMinutes + minutes,
        completedSessions: prev.completedSessions + 1,
      }));
    },
    []
  );

  const handleFocusStateChange = useCallback(
    (active: boolean, remainingSec: number | null, label: string) => {
      setFocusState((prev) => {
        if (prev.active === active && prev.remainingSec === remainingSec && prev.label === label) {
          return prev;
        }
        return { active, remainingSec, label };
      });
    },
    []
  );

  const handleWisdomDecision = useCallback(
    (delta: { principle: number; empathy: number; wisdom: number }) => {
      const bonusAwarded = (progress.wisdomCount + 1) % 5 === 0;
      setProgress((prev) => {
        const nextCount = prev.wisdomCount + 1;
        const awarded = nextCount % 5 === 0;
        const clamp = (v: number) => Math.max(0, Math.min(100, v));
        return {
          ...prev,
          wisdomCount: nextCount,
          stone: prev.stone + (awarded ? 20 : 0),
          inspiration: prev.inspiration + (awarded ? 10 : 0),
          stats: {
            principle: clamp(prev.stats.principle + delta.principle),
            empathy: clamp(prev.stats.empathy + delta.empathy),
            wisdom: clamp(prev.stats.wisdom + delta.wisdom),
          },
        };
      });
      return { bonusAwarded };
    },
    [progress.wisdomCount]
  );

  const handleIncomingNudge = useCallback(
    (fromName: string) => {
      audioEngine.playNudgeChime();
      if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        navigator.vibrate?.([80, 40, 80]);
      }
      setNudgeBanner(UI_DICT[locale].header.nudgeBanner(fromName));
      setTimeout(() => {
        setNudgeBanner(null);
      }, 5200);
    },
    [locale]
  );

  const handleOpenCodexMap = useCallback((mapId: number) => {
    setCodexMapId(mapId);
    setActiveTab('codex');
  }, []);

  const handleAwardInspiration = useCallback((amount: number) => {
    setProgress((prev) => ({
      ...prev,
      inspiration: prev.inspiration + amount,
    }));
  }, []);

  return (
    <div className="min-h-screen bg-[#F4F1EA] text-[#1B263B] transition-colors duration-200 dark:bg-[#0D1B2A] dark:text-[#F4F1EA]">
      {/* Top Nudge Banner ("点灯提醒") */}
      {nudgeBanner && (
        <div className="fixed inset-x-0 top-4 z-50 mx-auto flex max-w-md items-center justify-between gap-3 rounded-2xl border border-[#D4A373]/40 bg-[#1B263B] px-4 py-3 text-xs font-medium text-[#F4F1EA] shadow-2xl">
          <div className="flex items-center gap-2.5">
            <Lamp className="h-4 w-4 shrink-0 text-[#D4A373]" />
            <span>{nudgeBanner}</span>
          </div>
          <button
            type="button"
            onClick={() => setNudgeBanner(null)}
            aria-label={t.header.closeNudge}
            className="shrink-0 p-1 opacity-70 hover:opacity-100"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Clean 3-Zone Top Navigation Bar */}
      <header className="sticky top-0 z-30 h-14 border-b border-[#1B263B]/10 bg-[#F4F1EA]/90 backdrop-blur-md dark:border-[#F4F1EA]/10 dark:bg-[#0D1B2A]/90">
        <div className="mx-auto flex h-full max-w-7xl items-center justify-between gap-4 px-4 sm:gap-8 sm:px-6 lg:px-8">
          {/* Zone 1: Single-line Brand Wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab('focus')}
            className="font-display text-xl font-semibold tracking-tight text-[#1B263B] dark:text-[#F4F1EA] whitespace-nowrap shrink-0"
          >
            Oasis &amp; Stone
          </button>

          {/* Zone 2: Clean Single-line Text Navigation Links (Desktop) */}
          <nav
            aria-label={t.nav.mainAria}
            className="hidden items-center gap-7 text-sm font-medium md:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`relative py-1 transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? 'text-[#1B263B] dark:text-[#F4F1EA]'
                      : 'text-[#1B263B]/55 hover:text-[#1B263B] dark:text-[#F4F1EA]/55 dark:hover:text-[#F4F1EA]'
                  }`}
                >
                  {t.nav[item.id]}
                  {active && (
                    <span className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-[#D4A373]" />
                  )}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: PWA Install, Theme Toggle & Settings */}
          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton locale={locale} />
            <button
              type="button"
              onClick={() => setIsDark((d) => !d)}
              aria-label={isDark ? t.header.switchToLight : t.header.switchToDark}
              className="flex h-10 w-10 items-center justify-center rounded-lg text-[#1B263B]/75 transition hover:bg-[#1B263B]/6 dark:text-[#F4F1EA]/80 dark:hover:bg-[#F4F1EA]/10"
            >
              {isDark ? <Sun className="h-4 w-4 text-[#D4A373]" /> : <Moon className="h-4 w-4" />}
            </button>
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              aria-label={t.header.settingsAria}
              title={t.header.settings}
              className="flex h-10 items-center gap-1.5 rounded-lg border border-[#D4A373]/30 bg-[#1B263B]/[0.04] px-2.5 text-xs font-medium text-[#1B263B] transition hover:border-[#D4A373] hover:bg-[#D4A373]/12 dark:bg-[#F4F1EA]/[0.05] dark:text-[#F4F1EA] dark:hover:border-[#D4A373] dark:hover:bg-[#D4A373]/18"
            >
              <Settings className="h-4 w-4 text-[#D4A373]" />
              <span className="whitespace-nowrap">
                {locale === 'zh' ? '华文' : 'EN'}
              </span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content Canvas */}
      <main className="mx-auto max-w-7xl px-4 pt-6 pb-24 sm:px-6 lg:px-8 md:pb-12">
        {activeTab === 'focus' && (
          <FocusModule
            locale={locale}
            progress={progress}
            onSelectMap={handleSelectMap}
            onRestoreMap={handleRestoreMap}
            onCompleteFocus={handleCompleteFocus}
            onFocusStateChange={handleFocusStateChange}
            onOpenCodexMap={handleOpenCodexMap}
          />
        )}

        {activeTab === 'wisdom' && (
          <WisdomModule locale={locale} progress={progress} onDecision={handleWisdomDecision} />
        )}

        {activeTab === 'journal' && (
          <JournalModule
            progress={progress}
            dailyScripture={dailyScripture}
            onAwardInspiration={handleAwardInspiration}
          />
        )}

        {activeTab === 'community' && (
          <CommunityModule
            profile={profile}
            onUpdateProfile={handleUpdateProfile}
            roomId={roomId}
            onChangeRoom={handleChangeRoom}
            focusState={focusState}
            onIncomingNudge={handleIncomingNudge}
          />
        )}

        {activeTab === 'codex' && (
          <CodexModule
            locale={locale}
            progress={progress}
            dailyScripture={dailyScripture}
            selectedMapId={codexMapId}
            onSelectCodexMap={setCodexMapId}
          />
        )}
      </main>

      {/* Quiet Desktop Footer */}
      <footer className="hidden border-t border-[#1B263B]/8 py-6 text-center text-xs text-[#1B263B]/45 dark:border-[#F4F1EA]/8 dark:text-[#F4F1EA]/45 md:block">
        {t.header.footer}
      </footer>

      {/* Mobile Fixed Bottom Thumb-Zone Navigation Bar (compact height <= 15% cap with header) */}
      <nav
        aria-label={t.nav.mobileAria}
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[#1B263B]/10 bg-[#F4F1EA]/95 backdrop-blur-md pb-safe dark:border-[#F4F1EA]/10 dark:bg-[#0D1B2A]/95 md:hidden"
      >
        <div className="grid h-14 grid-cols-5 items-center">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`flex h-full flex-col items-center justify-center gap-0.5 transition-colors ${
                  active
                    ? 'text-[#1B263B] dark:text-[#D4A373]'
                    : 'text-[#1B263B]/45 dark:text-[#F4F1EA]/45'
                }`}
              >
                <Icon className="h-[19px] w-[19px]" />
                <span className="text-[10px] font-medium whitespace-nowrap">{t.nav[item.id]}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Settings Modal (Language & Theme) */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        locale={locale}
        onChangeLocale={setLocale}
        isDark={isDark}
        onChangeDark={setIsDark}
      />

      {/* Non-intrusive Offline Mode Indicator */}
      {!isOnline && (
        <div className="fixed bottom-18 left-4 z-50 flex items-center gap-2 rounded-xl bg-[#1B263B] px-3.5 py-2 text-xs font-medium text-[#F4F1EA] shadow-lg md:bottom-4">
          <WifiOff className="h-3.5 w-3.5 text-[#D4A373]" />
          {t.header.offline}
        </div>
      )}
    </div>
  );
}
