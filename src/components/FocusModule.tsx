import React, { useEffect, useRef, useState } from 'react';
import {
  Play,
  Pause,
  RotateCcw,
  Volume2,
  VolumeX,
  Lock,
  Unlock,
  Compass,
  Check,
  ChevronRight,
  Flame,
  Waves,
  CloudRain,
  Sparkles,
  BookOpen,
} from 'lucide-react';
import {
  MAP_TOTAL_COUNT,
  MAP_VOLUMES,
  getMapsByVolume,
  getVolumeByMapId,
  mapLevels,
} from '../data/mapsData';
import {
  UI_DICT,
  getMapDisplay,
  getVolumeDisplay,
  type UiLocale,
} from '../i18n/uiDictionary';
import type { ExplorerProgress, MapLevel, MapVolumeId, RestoreMapResult } from '../types';
import { audioEngine, type SoundChannel } from '../utils/audioEngine';
import { SceneCanvas } from './SceneCanvas';

interface FocusModuleProps {
  locale: UiLocale;
  progress: ExplorerProgress;
  onSelectMap: (mapId: number) => void;
  onRestoreMap: (map: MapLevel) => RestoreMapResult;
  onCompleteFocus: (minutes: number, stoneEarned: number, inspirationEarned: number, isQuickTest: boolean) => void;
  onFocusStateChange: (active: boolean, remainingSec: number | null, label: string) => void;
  onOpenCodexMap: (mapId: number) => void;
}

type TimerMode = 'countdown' | 'stopwatch';

interface PresetOption {
  id: string;
  label: string;
  seconds: number;
  stone: number;
  inspiration: number;
  isTest?: boolean;
}

const PRESETS: PresetOption[] = [
  { id: '25m', label: '25 分钟', seconds: 25 * 60, stone: 15, inspiration: 6 },
  { id: '45m', label: '45 分钟', seconds: 45 * 60, stone: 28, inspiration: 12 },
  { id: '60m', label: '60 分钟', seconds: 60 * 60, stone: 40, inspiration: 16 },
  { id: '10s', label: '10 秒测试', seconds: 10, stone: 12, inspiration: 6, isTest: true },
];

function formatClock(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const h = Math.floor(safe / 3600);
  const m = Math.floor((safe % 3600) / 60);
  const s = safe % 60;
  if (h > 0) {
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const FocusModule: React.FC<FocusModuleProps> = ({
  locale,
  progress,
  onSelectMap,
  onRestoreMap,
  onCompleteFocus,
  onFocusStateChange,
  onOpenCodexMap,
}) => {
  const t = UI_DICT[locale].focus;
  const currentMap = mapLevels.find((m) => m.id === progress.currentMapId) || mapLevels[0];
  const currentMapDisp = getMapDisplay(currentMap, locale);
  const currentVolume = getVolumeByMapId(currentMap.id);
  const currentVolumeDisp = getVolumeDisplay(currentVolume, locale);
  const restoration = progress.mapRestoration[currentMap.id] ?? (currentMap.id === 1 ? 25 : 0);

  const presetLabel = (id: string) => {
    if (id === '25m') return t.preset25;
    if (id === '45m') return t.preset45;
    if (id === '60m') return t.preset60;
    return t.preset10s;
  };

  const [activeVolume, setActiveVolume] = useState<MapVolumeId>(currentMap.volume);
  const [mode, setMode] = useState<TimerMode>('countdown');
  const [preset, setPreset] = useState<PresetOption>(PRESETS[0]);
  const [running, setRunning] = useState(false);
  const [displaySec, setDisplaySec] = useState(PRESETS[0].seconds);
  const [wakeLockEnabled, setWakeLockEnabled] = useState(false);
  const [wakeLockSupported, setWakeLockSupported] = useState(false);

  const [volumes, setVolumes] = useState<Record<SoundChannel, number>>({
    waves: 0,
    fire: 0,
    rain: 0,
  });

  const [settlement, setSettlement] = useState<{
    minutes: number;
    stone: number;
    inspiration: number;
    mapTitle: string;
    isTest: boolean;
  } | null>(null);
  const [restoreFeedback, setRestoreFeedback] = useState<string | null>(null);
  const [unlockedBanner, setUnlockedBanner] = useState<{
    clearedTitle: string;
    nextMap: MapLevel | null;
    newVolumeTitle?: string;
  } | null>(null);

  useEffect(() => {
    setActiveVolume(currentMap.volume);
  }, [currentMap.volume]);

  // Accurate timestamp refs immune to background tab sleep
  const startTimeRef = useRef<number | null>(null);
  const baseSecRef = useRef<number>(PRESETS[0].seconds);
  const wakeLockSentinelRef = useRef<{ release: () => Promise<void> } | null>(null);

  useEffect(() => {
    setWakeLockSupported(typeof navigator !== 'undefined' && 'wakeLock' in navigator);
  }, []);

  const releaseWakeLock = async () => {
    try {
      await wakeLockSentinelRef.current?.release();
    } catch {
      // Ignore
    }
    wakeLockSentinelRef.current = null;
    setWakeLockEnabled(false);
  };

  const toggleWakeLock = async () => {
    if (!wakeLockSupported) return;
    if (wakeLockEnabled) {
      await releaseWakeLock();
      return;
    }
    try {
      const nav = navigator as unknown as {
        wakeLock: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      wakeLockSentinelRef.current = await nav.wakeLock.request('screen');
      setWakeLockEnabled(true);
    } catch {
      setWakeLockEnabled(false);
    }
  };

  useEffect(() => {
    return () => {
      releaseWakeLock();
    };
  }, []);

  // Re-sync clock with Date.now() every 250ms and on visibilitychange
  useEffect(() => {
    if (!running) {
      onFocusStateChange(false, null, t.statusExploring(currentMapDisp.title));
      return;
    }

    const tick = () => {
      if (startTimeRef.current === null) return;
      const elapsedSec = (Date.now() - startTimeRef.current) / 1000;

      if (mode === 'countdown') {
        const remaining = Math.max(0, Math.ceil(baseSecRef.current - elapsedSec));
        setDisplaySec(remaining);
        onFocusStateChange(true, remaining, t.statusFocusing(currentMapDisp.title));

        if (remaining <= 0) {
          setRunning(false);
          startTimeRef.current = null;
          baseSecRef.current = preset.seconds;
          setDisplaySec(preset.seconds);
          audioEngine.playFocusCompleteBell();
          if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
            navigator.vibrate?.([120, 60, 120]);
          }
          const mins = preset.isTest ? 1 : Math.round(preset.seconds / 60);
          onCompleteFocus(mins, preset.stone, preset.inspiration, Boolean(preset.isTest));
          setSettlement({
            minutes: mins,
            stone: preset.stone,
            inspiration: preset.inspiration,
            mapTitle: currentMapDisp.title,
            isTest: Boolean(preset.isTest),
          });
          onFocusStateChange(false, null, t.statusFinished(currentMapDisp.title));
        }
      } else {
        const total = Math.floor(baseSecRef.current + elapsedSec);
        setDisplaySec(total);
        onFocusStateChange(true, total, t.statusStopwatch(currentMapDisp.title));
      }
    };

    tick();
    const id = setInterval(tick, 250);
    const onVis = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [running, mode, preset, currentMapDisp.title, t, onCompleteFocus, onFocusStateChange]);

  const handleToggleRun = () => {
    if (running) {
      // Pause and capture exact elapsed
      if (startTimeRef.current !== null) {
        const elapsedSec = (Date.now() - startTimeRef.current) / 1000;
        if (mode === 'countdown') {
          baseSecRef.current = Math.max(0, baseSecRef.current - elapsedSec);
          setDisplaySec(Math.ceil(baseSecRef.current));
        } else {
          baseSecRef.current = baseSecRef.current + elapsedSec;
          setDisplaySec(Math.floor(baseSecRef.current));
        }
      }
      startTimeRef.current = null;
      setRunning(false);
    } else {
      startTimeRef.current = Date.now();
      setRunning(true);
    }
  };

  const handleReset = () => {
    setRunning(false);
    startTimeRef.current = null;
    if (mode === 'countdown') {
      baseSecRef.current = preset.seconds;
      setDisplaySec(preset.seconds);
    } else {
      baseSecRef.current = 0;
      setDisplaySec(0);
    }
  };

  const handleFinishStopwatch = () => {
    const elapsedTotal =
      running && startTimeRef.current !== null
        ? Math.floor(baseSecRef.current + (Date.now() - startTimeRef.current) / 1000)
        : Math.floor(baseSecRef.current);
    setRunning(false);
    startTimeRef.current = null;
    baseSecRef.current = 0;
    setDisplaySec(0);
    if (elapsedTotal < 10) return;

    const mins = Math.max(1, Math.round(elapsedTotal / 60));
    const stone = Math.max(6, Math.round(mins * 0.65));
    const inspiration = Math.max(3, Math.round(mins * 0.28));
    audioEngine.playFocusCompleteBell();
    onCompleteFocus(mins, stone, inspiration, elapsedTotal < 60);
    setSettlement({
      minutes: mins,
      stone,
      inspiration,
      mapTitle: currentMapDisp.title,
      isTest: elapsedTotal < 60,
    });
  };

  const handleSelectMode = (nextMode: TimerMode) => {
    if (running) return;
    setMode(nextMode);
    if (nextMode === 'countdown') {
      baseSecRef.current = preset.seconds;
      setDisplaySec(preset.seconds);
    } else {
      baseSecRef.current = 0;
      setDisplaySec(0);
    }
  };

  const handleSelectPreset = (p: PresetOption) => {
    if (running) return;
    setPreset(p);
    setMode('countdown');
    baseSecRef.current = p.seconds;
    setDisplaySec(p.seconds);
  };

  const handleVolumeChange = (channel: SoundChannel, pct: number) => {
    setVolumes((prev) => ({ ...prev, [channel]: pct }));
    audioEngine.setVolume(channel, pct / 100);
  };

  const anySoundActive = volumes.waves > 0 || volumes.fire > 0 || volumes.rain > 0;

  const handleMuteAll = () => {
    audioEngine.stopAllAmbient();
    setVolumes({ waves: 0, fire: 0, rain: 0 });
  };

  const triggerRestore = () => {
    if (restoration >= 100) return;
    const res = onRestoreMap(currentMap);
    if (res.ok) {
      if (res.cleared) {
        const nextVol = res.unlockedNext ? getVolumeByMapId(res.unlockedNext.id) : null;
        const nextVolDisp = nextVol ? getVolumeDisplay(nextVol, locale) : null;
        const nextDisp = res.unlockedNext ? getMapDisplay(res.unlockedNext, locale) : null;
        const isNewVolume =
          res.unlockedNext && res.unlockedNext.volume !== currentMap.volume && nextVolDisp
            ? `${nextVolDisp.order} · ${nextVolDisp.title}`
            : undefined;
        setUnlockedBanner({
          clearedTitle: currentMapDisp.title,
          nextMap: res.unlockedNext ?? null,
          newVolumeTitle: isNewVolume,
        });
        setRestoreFeedback(
          res.unlockedNext && nextDisp
            ? t.feedbackClearedNext(res.unlockedNext.code, nextDisp.title)
            : t.feedbackClearedAll
        );
      } else {
        setRestoreFeedback(t.feedbackStep);
      }
    } else {
      setRestoreFeedback(
        t.feedbackInsufficient(currentMap.stoneCostPerStep, currentMap.inspirationCostPerStep)
      );
    }
    setTimeout(() => setRestoreFeedback(null), 3200);
  };

  const handleRestoreClick = () => {
    triggerRestore();
  };

  const activeVolumeMeta = MAP_VOLUMES.find((v) => v.id === activeVolume) || MAP_VOLUMES[0];
  const visibleMaps = getMapsByVolume(activeVolume);
  const unlockedSet = new Set(progress.unlockedMapIds);
  const totalClearedCount = mapLevels.filter(
    (m) => (progress.mapRestoration[m.id] ?? (m.id === 1 ? 25 : 0)) >= 100
  ).length;
  const nextSequentialMap =
    restoration >= 100 && currentMap.id < MAP_TOTAL_COUNT && unlockedSet.has(currentMap.id + 1)
      ? mapLevels.find((m) => m.id === currentMap.id + 1) ?? null
      : null;

  const timerRatio =
    mode === 'countdown'
      ? Math.max(0, Math.min(1, 1 - displaySec / Math.max(1, preset.seconds)))
      : (displaySec % 60) / 60;

  const canAffordRestore =
    restoration < 100 &&
    progress.stone >= currentMap.stoneCostPerStep &&
    progress.inspiration >= currentMap.inspirationCostPerStep;

  return (
    <div className="space-y-8">
      {/* Main 2-column Hero Split: Interactive Historical Scene + Focus Console */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-stretch">
        {/* Left: Dominant Visual Anchor — 16:9 Historical Scene with Fog Restoration */}
        <div className="flex flex-col lg:col-span-7">
          <SceneCanvas
            map={currentMap}
            restoration={restoration}
            className="aspect-[16/10] w-full rounded-2xl border border-[#1B263B]/10 dark:border-[#F4F1EA]/10 lg:aspect-auto lg:h-full lg:min-h-[460px]"
          >
            {/* Top subtle unboxed chapter metadata */}
            <div className="absolute inset-x-0 top-0 flex items-center justify-between gap-4 bg-gradient-to-b from-[#0D1B2A]/70 via-[#0D1B2A]/25 to-transparent p-5 text-xs text-[#F4F1EA]/90">
              <div className="flex items-center gap-2 truncate">
                <span className="font-mono-tab font-semibold text-[#D4A373]">
                  {currentMap.code} / {MAP_TOTAL_COUNT}
                </span>
                <span aria-hidden="true">·</span>
                <span className="hidden sm:inline text-[#E8D5BD]">{currentVolumeDisp.shortTitle}</span>
                <span aria-hidden="true" className="hidden sm:inline">·</span>
                <span>{currentMapDisp.sourceBook}</span>
                <span aria-hidden="true" className="hidden md:inline">·</span>
                <span className="hidden md:inline text-[#F4F1EA]/75">{currentMap.era}</span>
              </div>
              <button
                type="button"
                onClick={() => onOpenCodexMap(currentMap.id)}
                className="flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-lg bg-[#0D1B2A]/55 px-3 py-1.5 text-xs font-medium text-[#F4F1EA] backdrop-blur-sm transition hover:bg-[#0D1B2A]/80 whitespace-nowrap"
              >
                <BookOpen className="h-3.5 w-3.5 text-[#D4A373]" />
                {t.viewCodex}
              </button>
            </div>

            {/* Bottom editorial caption & fog-restoration bar */}
            <div className="absolute inset-x-0 bottom-0 p-5 sm:p-6 text-[#F4F1EA]">
              <p className="text-xs text-[#E8D5BD]">
                {currentMap.region} · {currentMapDisp.subtitle}
              </p>
              <h1 className="font-display mt-1 text-2xl font-semibold tracking-tight text-balance sm:text-4xl">
                {currentMapDisp.title}
              </h1>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#F4F1EA]/85">
                {currentMap.focusTheme}
              </p>

              {/* Restoration progress bar + action */}
              <div className="mt-5 flex flex-col gap-3 border-t border-[#F4F1EA]/15 pt-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between text-xs text-[#F4F1EA]/85">
                    <span>{t.fogProgress}</span>
                    <span className="font-mono-tab font-semibold text-[#D4A373]">{restoration}%</span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[#F4F1EA]/20">
                    <div
                      className="h-full rounded-full bg-[#D4A373] transition-all duration-700 ease-out"
                      style={{ width: `${restoration}%` }}
                    />
                  </div>
                </div>

                {restoration < 100 ? (
                  <button
                    type="button"
                    onClick={handleRestoreClick}
                    className={`flex min-h-[42px] shrink-0 items-center justify-center gap-2 rounded-xl px-4 py-2 text-xs font-semibold transition whitespace-nowrap ${
                      canAffordRestore
                        ? 'bg-[#D4A373] text-[#0D1B2A] hover:bg-[#dfB285] active:scale-[0.98]'
                        : 'bg-[#F4F1EA]/15 text-[#F4F1EA]/80 hover:bg-[#F4F1EA]/25'
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    {t.restoreBtn(currentMap.stoneCostPerStep, currentMap.inspirationCostPerStep)}
                  </button>
                ) : nextSequentialMap ? (
                  <button
                    type="button"
                    onClick={() => {
                      setUnlockedBanner(null);
                      onSelectMap(nextSequentialMap.id);
                    }}
                    className="flex min-h-[42px] shrink-0 items-center justify-center gap-1.5 rounded-xl bg-[#D4A373] px-4 py-2 text-xs font-semibold text-[#0D1B2A] transition hover:bg-[#dfb285] active:scale-[0.98] whitespace-nowrap"
                  >
                    <Check className="h-3.5 w-3.5" />
                    {t.clearedNextBtn(
                      nextSequentialMap.code,
                      getMapDisplay(nextSequentialMap, locale).title
                    )}
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5 text-xs font-medium text-[#E8D5BD] whitespace-nowrap">
                    <Check className="h-4 w-4 text-[#D4A373]" />
                    {t.fullyRestored}
                  </div>
                )}
              </div>

              {unlockedBanner && (
                <div className="mt-3 flex flex-col gap-2.5 rounded-xl border border-[#D4A373]/45 bg-[#0D1B2A]/85 px-4 py-3 text-xs text-[#F4F1EA] backdrop-blur-md sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="font-semibold text-[#D4A373]">
                      {unlockedBanner.newVolumeTitle
                        ? t.newVolumePrefix(unlockedBanner.newVolumeTitle)
                        : unlockedBanner.nextMap
                          ? t.newLevelUnlocked(unlockedBanner.nextMap.code)
                          : t.allClearedTitle}
                    </p>
                    <p className="mt-0.5 text-[#F4F1EA]/85">
                      {unlockedBanner.nextMap
                        ? t.nextLevelBody(
                            unlockedBanner.clearedTitle,
                            getMapDisplay(unlockedBanner.nextMap, locale).title
                          )
                        : t.allClearedBody(unlockedBanner.clearedTitle)}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {unlockedBanner.nextMap && (
                      <button
                        type="button"
                        onClick={() => {
                          const targetId = unlockedBanner.nextMap!.id;
                          setUnlockedBanner(null);
                          onSelectMap(targetId);
                        }}
                        className="flex min-h-[36px] items-center gap-1 rounded-lg bg-[#D4A373] px-3 py-1.5 text-xs font-semibold text-[#0D1B2A] transition hover:bg-[#dfb285] whitespace-nowrap"
                      >
                        {t.goNextLevel}
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setUnlockedBanner(null)}
                      className="min-h-[36px] rounded-lg px-2.5 py-1.5 text-xs text-[#F4F1EA]/70 hover:text-[#F4F1EA] whitespace-nowrap"
                    >
                      {t.stayHere}
                    </button>
                  </div>
                </div>
              )}

              {restoreFeedback && !unlockedBanner && (
                <p className="mt-2 text-xs text-[#F3D7B4]">{restoreFeedback}</p>
              )}
            </div>
          </SceneCanvas>
        </div>

        {/* Right: Focus Timer Console + Ambient Soundscape Mixer */}
        <div className="flex flex-col justify-between gap-6 rounded-2xl border border-[#1B263B]/10 bg-white/75 p-5 dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/70 sm:p-6 lg:col-span-5">
          {/* Timer Header & Mode Toggle */}
          <div>
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1 rounded-lg bg-[#1B263B]/6 p-1 dark:bg-[#0D1B2A]/60">
                <button
                  type="button"
                  onClick={() => handleSelectMode('countdown')}
                  disabled={running}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                    mode === 'countdown'
                      ? 'bg-white text-[#1B263B] shadow-sm dark:bg-[#1B263B] dark:text-[#F4F1EA]'
                      : 'text-[#1B263B]/65 hover:text-[#1B263B] dark:text-[#F4F1EA]/65 dark:hover:text-[#F4F1EA]'
                  } disabled:opacity-60`}
                >
                  {t.countdown}
                </button>
                <button
                  type="button"
                  onClick={() => handleSelectMode('stopwatch')}
                  disabled={running}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                    mode === 'stopwatch'
                      ? 'bg-white text-[#1B263B] shadow-sm dark:bg-[#1B263B] dark:text-[#F4F1EA]'
                      : 'text-[#1B263B]/65 hover:text-[#1B263B] dark:text-[#F4F1EA]/65 dark:hover:text-[#F4F1EA]'
                  } disabled:opacity-60`}
                >
                  {t.stopwatch}
                </button>
              </div>

              {wakeLockSupported && (
                <button
                  type="button"
                  onClick={toggleWakeLock}
                  title={t.wakeLockTitle}
                  className={`flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                    wakeLockEnabled
                      ? 'bg-[#606C38]/15 text-[#606C38] dark:bg-[#606C38]/30 dark:text-[#C5D19B]'
                      : 'text-[#1B263B]/60 hover:bg-[#1B263B]/5 dark:text-[#F4F1EA]/65 dark:hover:bg-[#F4F1EA]/10'
                  }`}
                >
                  {wakeLockEnabled ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
                  {wakeLockEnabled ? t.wakeLockOn : t.wakeLockOff}
                </button>
              )}
            </div>

            {/* Clean Typographic Clock with Circular Hairline Progress */}
            <div className="my-6 flex flex-col items-center">
              <div className="relative flex h-44 w-44 items-center justify-center">
                <svg className="h-full w-full -rotate-90" viewBox="0 0 180 180">
                  <circle
                    cx="90"
                    cy="90"
                    r="82"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                    className="text-[#1B263B]/10 dark:text-[#F4F1EA]/12"
                  />
                  <circle
                    cx="90"
                    cy="90"
                    r="82"
                    fill="none"
                    stroke="#D4A373"
                    strokeWidth="3.5"
                    strokeLinecap="round"
                    strokeDasharray={2 * Math.PI * 82}
                    strokeDashoffset={2 * Math.PI * 82 * (1 - timerRatio)}
                    className="transition-[stroke-dashoffset] duration-300 ease-out"
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="font-mono-tab text-4xl font-semibold tracking-tight text-[#1B263B] dark:text-[#F4F1EA]">
                    {formatClock(displaySec)}
                  </span>
                  <span className="mt-1 px-2 text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/60">
                    {running
                      ? mode === 'countdown'
                        ? t.deepFocus
                        : t.freeTimer
                      : mode === 'countdown'
                        ? t.completeReward(preset.stone, preset.inspiration)
                        : t.settleAnytime}
                  </span>
                </div>
              </div>

              {/* Duration Presets (countdown mode) */}
              {mode === 'countdown' && (
                <div className="mt-4 grid w-full grid-cols-4 gap-1.5">
                  {PRESETS.map((p) => {
                    const active = preset.id === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        disabled={running}
                        onClick={() => handleSelectPreset(p)}
                        className={`min-h-[38px] rounded-lg px-2 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                          active
                            ? 'bg-[#1B263B] text-[#F4F1EA] dark:bg-[#D4A373] dark:text-[#0D1B2A]'
                            : 'bg-[#1B263B]/5 text-[#1B263B]/75 hover:bg-[#1B263B]/10 dark:bg-[#0D1B2A]/45 dark:text-[#F4F1EA]/75 dark:hover:bg-[#0D1B2A]/75'
                        } disabled:opacity-50`}
                      >
                        {presetLabel(p.id)}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Primary Timer Controls */}
              <div className="mt-5 flex w-full items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleToggleRun}
                  className="flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#1B263B] px-5 py-2.5 text-sm font-semibold text-[#F4F1EA] transition hover:bg-[#253552] active:scale-[0.98] dark:bg-[#D4A373] dark:text-[#0D1B2A] dark:hover:bg-[#dfB285] whitespace-nowrap"
                >
                  {running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  {running ? t.pause : t.start}
                </button>

                {mode === 'stopwatch' && displaySec >= 10 && (
                  <button
                    type="button"
                    onClick={handleFinishStopwatch}
                    className="flex min-h-[46px] items-center justify-center rounded-xl bg-[#606C38] px-4 py-2.5 text-xs font-semibold text-[#F4F1EA] transition hover:bg-[#515c2f] whitespace-nowrap"
                  >
                    {t.settle}
                  </button>
                )}

                <button
                  type="button"
                  onClick={handleReset}
                  aria-label={t.resetAria}
                  className="flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-xl border border-[#1B263B]/12 text-[#1B263B]/70 transition hover:bg-[#1B263B]/5 dark:border-[#F4F1EA]/12 dark:text-[#F4F1EA]/75 dark:hover:bg-[#F4F1EA]/10"
                >
                  <RotateCcw className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Hairline divider + Web Audio API 3-Channel Ambient Soundscape Mixer */}
          <div className="border-t border-[#1B263B]/10 pt-5 dark:border-[#F4F1EA]/10">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                {t.soundTitle}
              </span>
              {anySoundActive ? (
                <button
                  type="button"
                  onClick={handleMuteAll}
                  className="flex items-center gap-1 text-xs text-[#1B263B]/60 hover:text-[#1B263B] dark:text-[#F4F1EA]/65 dark:hover:text-[#F4F1EA]"
                >
                  <VolumeX className="h-3.5 w-3.5" />
                  {t.muteAll}
                </button>
              ) : (
                <span className="flex items-center gap-1 text-xs text-[#1B263B]/45 dark:text-[#F4F1EA]/45">
                  <Volume2 className="h-3.5 w-3.5" />
                  {t.liveSynth}
                </span>
              )}
            </div>

            <div className="space-y-3">
              {[
                { key: 'waves' as SoundChannel, label: t.soundWaves, icon: Waves },
                { key: 'fire' as SoundChannel, label: t.soundFire, icon: Flame },
                { key: 'rain' as SoundChannel, label: t.soundRain, icon: CloudRain },
              ].map(({ key, label, icon: Icon }) => (
                <div key={key} className="flex items-center gap-3">
                  <Icon className="h-4 w-4 shrink-0 text-[#D4A373]" />
                  <span className="w-28 shrink-0 text-xs text-[#1B263B]/80 dark:text-[#F4F1EA]/80">
                    {label}
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={volumes[key]}
                    aria-label={label}
                    onChange={(e) => handleVolumeChange(key, Number(e.target.value))}
                    className="oasis-slider flex-1 bg-[#1B263B]/12 dark:bg-[#F4F1EA]/15"
                  />
                  <span className="font-mono-tab w-8 text-right text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                    {volumes[key]}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Full-width 4-column Quiet Explorer Metrics Strip */}
      <section className="grid grid-cols-2 gap-4 border-y border-[#1B263B]/10 py-5 dark:border-[#F4F1EA]/10 sm:grid-cols-4">
        <div>
          <p className="text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">{t.statStone}</p>
          <p className="font-mono-tab mt-1 text-2xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
            {progress.stone}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">{t.statInsp}</p>
          <p className="font-mono-tab mt-1 text-2xl font-semibold text-[#D4A373]">
            {progress.inspiration}
          </p>
        </div>
        <div>
          <p className="text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">{t.statMinutes}</p>
          <p className="font-mono-tab mt-1 text-2xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
            {progress.totalFocusMinutes}{' '}
            <span className="text-xs font-normal opacity-60">{t.unitMinutes}</span>
          </p>
        </div>
        <div>
          <p className="text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">{t.statCleared}</p>
          <p className="font-mono-tab mt-1 text-2xl font-semibold text-[#606C38] dark:text-[#B4C67E]">
            {totalClearedCount}
            <span className="text-xs font-normal opacity-60"> / {MAP_TOTAL_COUNT}</span>
          </p>
        </div>
      </section>

      {/* 36 Historical Exploration Maps — 3-Volume Selector Grid */}
      <section className="space-y-5">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
              {t.gridTitle}
            </h2>
            <p className="mt-1 text-sm text-[#1B263B]/65 dark:text-[#F4F1EA]/65">
              {t.gridSub(MAP_TOTAL_COUNT)}
            </p>
          </div>
          <span className="flex items-center gap-1.5 text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
            <Compass className="h-3.5 w-3.5 text-[#D4A373]" />
            {t.unlockedCount(progress.unlockedMapIds.length, MAP_TOTAL_COUNT)}
          </span>
        </div>

        {/* 3-Volume Segmented Tab Bar */}
        <div
          role="tablist"
          aria-label={t.volumesAria}
          className="grid grid-cols-1 gap-2 sm:grid-cols-3"
        >
          {MAP_VOLUMES.map((vol) => {
            const volDisp = getVolumeDisplay(vol, locale);
            const volMaps = getMapsByVolume(vol.id);
            const volCleared = volMaps.filter(
              (m) => (progress.mapRestoration[m.id] ?? (m.id === 1 ? 25 : 0)) >= 100
            ).length;
            const volUnlocked = volMaps.filter((m) => unlockedSet.has(m.id)).length;
            const isSelected = activeVolume === vol.id;
            return (
              <button
                key={vol.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => setActiveVolume(vol.id)}
                className={`flex flex-col rounded-xl border px-4 py-3 text-left transition ${
                  isSelected
                    ? 'border-[#D4A373] bg-white shadow-sm dark:bg-[#1B263B]'
                    : 'border-[#1B263B]/10 bg-white/55 hover:border-[#D4A373]/55 dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/40 dark:hover:bg-[#1B263B]/70'
                }`}
              >
                <div className="flex items-center justify-between text-[11px] text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                  <span className={isSelected ? 'font-semibold text-[#D4A373]' : ''}>
                    {volDisp.order} · {String(vol.range[0]).padStart(2, '0')}–{String(vol.range[1]).padStart(2, '0')}
                  </span>
                  <span className="font-mono-tab">
                    {volUnlocked === 0 ? t.volLocked : `${volCleared} / ${volMaps.length}`}
                  </span>
                </div>
                <span className="mt-0.5 text-sm font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                  {volDisp.title}
                </span>
              </button>
            );
          })}
        </div>

        <p className="text-xs text-[#1B263B]/60 dark:text-[#F4F1EA]/60">
          {getVolumeDisplay(activeVolumeMeta, locale).order} ·{' '}
          {getVolumeDisplay(activeVolumeMeta, locale).subtitle}
        </p>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {visibleMaps.map((m) => {
            const disp = getMapDisplay(m, locale);
            const pct = progress.mapRestoration[m.id] ?? (m.id === 1 ? 25 : 0);
            const isUnlocked = unlockedSet.has(m.id);
            const isCleared = pct >= 100;
            const active = m.id === currentMap.id;
            const prevCode = String(m.id - 1).padStart(2, '0');
            return (
              <button
                key={m.id}
                type="button"
                disabled={!isUnlocked}
                onClick={() => {
                  if (!isUnlocked) return;
                  setUnlockedBanner(null);
                  onSelectMap(m.id);
                }}
                className={`group flex flex-col overflow-hidden rounded-xl border text-left transition duration-200 ${
                  !isUnlocked
                    ? 'cursor-not-allowed border-[#1B263B]/8 bg-white/35 opacity-75 dark:border-[#F4F1EA]/8 dark:bg-[#1B263B]/25'
                    : active
                      ? 'border-[#D4A373] bg-white shadow-sm dark:bg-[#1B263B]'
                      : 'border-[#1B263B]/10 bg-white/60 hover:border-[#D4A373]/60 hover:bg-white dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/45 dark:hover:bg-[#1B263B]/80'
                }`}
              >
                <div className="relative aspect-[16/9] w-full overflow-hidden bg-[#1B263B]">
                  <img
                    src={m.imageUrl}
                    alt={disp.title}
                    referrerPolicy="no-referrer"
                    className={`h-full w-full object-cover transition-transform duration-500 ${
                      isUnlocked ? 'group-hover:scale-105' : 'scale-[1.02]'
                    }`}
                    style={{
                      filter: isUnlocked
                        ? `${m.imageFilter} grayscale(${((1 - pct / 100) * 0.72).toFixed(2)}) brightness(${(0.75 + (pct / 100) * 0.25).toFixed(2)})`
                        : `${m.imageFilter} grayscale(0.95) brightness(0.45) blur(1.5px)`,
                    }}
                  />
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ background: m.tintOverlay }}
                  />
                  {!isUnlocked && (
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-[#0D1B2A]/45 px-3 text-center text-[#F4F1EA]">
                      <Lock className="h-4 w-4 text-[#D4A373]" />
                      <span className="text-[11px] font-medium text-[#F4F1EA]/90">
                        {t.unlockHintOverlay(prevCode)}
                      </span>
                    </div>
                  )}
                  <div className="absolute inset-x-0 bottom-0 h-1 bg-[#0D1B2A]/50">
                    <div
                      className="h-full bg-[#D4A373] transition-all duration-500"
                      style={{ width: `${isUnlocked ? pct : 0}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-1 flex-col justify-between p-3.5">
                  <div>
                    <div className="flex items-center justify-between text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                      <span>
                        <span className="font-mono-tab font-semibold text-[#D4A373]">{m.code}</span> ·{' '}
                        {disp.sourceBook}
                      </span>
                      <span className="font-mono-tab">
                        {!isUnlocked ? t.statusLocked : `${pct}%`}
                      </span>
                    </div>
                    <h3 className="mt-1 text-sm font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                      {disp.title}
                    </h3>
                    <p className="mt-0.5 text-xs text-[#1B263B]/60 dark:text-[#F4F1EA]/60">
                      {disp.subtitle}
                    </p>
                  </div>
                  <div
                    className={`mt-2.5 flex items-center justify-between text-xs font-medium ${
                      !isUnlocked
                        ? 'text-[#1B263B]/40 dark:text-[#F4F1EA]/40'
                        : isCleared
                          ? 'text-[#606C38] dark:text-[#B4C67E]'
                          : 'text-[#D4A373]'
                    }`}
                  >
                    <span>
                      {!isUnlocked
                        ? t.cardLocked
                        : active
                          ? t.cardActive
                          : isCleared
                            ? t.cardCleared
                            : t.cardSwitch}
                    </span>
                    {isUnlocked ? (
                      isCleared ? (
                        <Check className="h-3.5 w-3.5" />
                      ) : (
                        <ChevronRight className="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" />
                      )
                    ) : (
                      <Lock className="h-3 w-3" />
                    )}
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Focus Completion Settlement Modal */}
      {settlement && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1B2A]/65 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl border border-[#D4A373]/30 bg-[#F4F1EA] p-6 text-[#1B263B] shadow-2xl dark:bg-[#1B263B] dark:text-[#F4F1EA]">
            <p className="text-xs font-medium text-[#606C38] dark:text-[#B4C67E]">
              {settlement.isTest ? t.settleTestEyebrow : t.settleEyebrow}
            </p>
            <h3 className="font-display mt-1 text-3xl font-semibold">{t.settleTitle}</h3>
            <p className="mt-2 text-sm leading-relaxed text-[#1B263B]/70 dark:text-[#F4F1EA]/75">
              {t.settleDesc(settlement.mapTitle, settlement.minutes)}
            </p>

            <div className="my-5 grid grid-cols-2 gap-3 border-y border-[#1B263B]/10 py-4 dark:border-[#F4F1EA]/12">
              <div>
                <p className="text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">{t.labelStone}</p>
                <p className="font-mono-tab mt-0.5 text-2xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                  +{settlement.stone}
                </p>
              </div>
              <div>
                <p className="text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">{t.labelInsp}</p>
                <p className="font-mono-tab mt-0.5 text-2xl font-semibold text-[#D4A373]">
                  +{settlement.inspiration}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              {restoration < 100 &&
                progress.stone >= currentMap.stoneCostPerStep &&
                progress.inspiration >= currentMap.inspirationCostPerStep && (
                  <button
                    type="button"
                    onClick={() => {
                      triggerRestore();
                      setSettlement(null);
                    }}
                    className="flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[#D4A373] px-4 py-2 text-sm font-semibold text-[#0D1B2A] transition hover:bg-[#dfb285]"
                  >
                    <Sparkles className="h-4 w-4" />
                    {t.restoreNow}
                  </button>
                )}
              <button
                type="button"
                onClick={() => setSettlement(null)}
                className="flex min-h-[44px] flex-1 items-center justify-center rounded-xl bg-[#1B263B] px-4 py-2 text-sm font-medium text-[#F4F1EA] transition hover:bg-[#253552] dark:bg-[#0D1B2A] dark:hover:bg-[#142538]"
              >
                {t.collectContinue}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
