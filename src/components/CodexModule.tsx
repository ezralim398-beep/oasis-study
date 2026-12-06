import React, { useEffect, useMemo, useState } from 'react';
import { Download, RefreshCw, Maximize2, X, Lock } from 'lucide-react';
import { MAP_VOLUMES, getMapsByVolume, mapLevels } from '../data/mapsData';
import type { DailyScriptureController } from '../hooks/useDailyScripture';
import {
  POSTER_THEME_EN,
  UI_DICT,
  getMapDisplay,
  getVolumeDisplay,
  type UiLocale,
} from '../i18n/uiDictionary';
import type { ExplorerProgress, MapLevel, MapVolumeId } from '../types';
import { SceneCanvas } from './SceneCanvas';

interface CodexModuleProps {
  locale: UiLocale;
  progress: ExplorerProgress;
  dailyScripture: DailyScriptureController;
  selectedMapId: number | null;
  onSelectCodexMap: (id: number | null) => void;
}

interface PosterTheme {
  id: string;
  label: string;
  bgStart: string;
  bgEnd: string;
  ink: string;
  muted: string;
  accent: string;
  border: string;
}

const POSTER_THEMES: PosterTheme[] = [
  {
    id: 'sandstone',
    label: '沙漠砂岩',
    bgStart: '#EFE6D8',
    bgEnd: '#DFCFB8',
    ink: '#1B263B',
    muted: '#5A5246',
    accent: '#9C6B3B',
    border: 'rgba(27,38,59,0.18)',
  },
  {
    id: 'night',
    label: '深邃夜空',
    bgStart: '#0D1B2A',
    bgEnd: '#1B263B',
    ink: '#F4F1EA',
    muted: '#B8C1CE',
    accent: '#D4A373',
    border: 'rgba(212,163,115,0.35)',
  },
  {
    id: 'olive',
    label: '橄榄羊皮',
    bgStart: '#2C3522',
    bgEnd: '#465230',
    ink: '#F4F1EA',
    muted: '#CED6BE',
    accent: '#DFC29B',
    border: 'rgba(244,241,234,0.25)',
  },
  {
    id: 'marble',
    label: '古典大理石',
    bgStart: '#F8F6F1',
    bgEnd: '#E9E4DA',
    ink: '#1F242B',
    muted: '#61666D',
    accent: '#606C38',
    border: 'rgba(31,36,43,0.14)',
  },
];

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  let current = '';
  for (const ch of text) {
    const test = current + ch;
    if (ctx.measureText(test).width > maxWidth && current.length > 0) {
      lines.push(current);
      current = ch;
    } else {
      current = test;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export const CodexModule: React.FC<CodexModuleProps> = ({
  locale,
  progress,
  dailyScripture,
  selectedMapId,
  onSelectCodexMap,
}) => {
  const t = UI_DICT[locale].codex;
  const [posterTheme, setPosterTheme] = useState<PosterTheme>(POSTER_THEMES[1]);
  const [readingTab, setReadingTab] = useState<'history' | 'psychology' | 'scripture'>('history');
  const [fullscreenMap, setFullscreenMap] = useState<MapLevel | null>(null);
  const [exportTip, setExportTip] = useState(false);

  const activeScripture = dailyScripture.current;
  const activeQuote = {
    title: activeScripture.theme,
    quote: activeScripture.verse,
    ref: activeScripture.ref,
    modernNote: activeScripture.modernNote,
  };
  const activeMap = useMemo(
    () => mapLevels.find((m) => m.id === (selectedMapId ?? progress.currentMapId)) || mapLevels[0],
    [selectedMapId, progress.currentMapId]
  );
  const activeMapDisp = getMapDisplay(activeMap, locale);
  const [activeVolume, setActiveVolume] = useState<MapVolumeId>(activeMap.volume);

  useEffect(() => {
    setActiveVolume(activeMap.volume);
  }, [activeMap.volume]);

  const unlockedSet = useMemo(() => new Set(progress.unlockedMapIds), [progress.unlockedMapIds]);
  const visibleMaps = useMemo(() => getMapsByVolume(activeVolume), [activeVolume]);

  const dateLabel = useMemo(() => {
    const d = new Date();
    return `${d.getFullYear()}.${String(d.getMonth() + 1).padStart(2, '0')}.${String(d.getDate()).padStart(2, '0')}`;
  }, []);

  const handleExportPoster = () => {
    const canvas = document.createElement('canvas');
    const W = 1080;
    const H = 1440;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Background gradient
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, posterTheme.bgStart);
    grad.addColorStop(1, posterTheme.bgEnd);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Subtle organic grain texture
    ctx.fillStyle = posterTheme.id === 'night' || posterTheme.id === 'olive'
      ? 'rgba(255,255,255,0.022)'
      : 'rgba(27,38,59,0.025)';
    for (let i = 0; i < 4200; i++) {
      const gx = (i * 197.3) % W;
      const gy = (i * 311.7) % H;
      ctx.fillRect(gx, gy, 2, 2);
    }

    // Outer museum hairline frame
    ctx.strokeStyle = posterTheme.border;
    ctx.lineWidth = 2;
    ctx.strokeRect(72, 72, W - 144, H - 144);

    // Top metadata
    ctx.fillStyle = posterTheme.accent;
    ctx.font = '500 28px "DM Sans", "Noto Sans SC", sans-serif';
    ctx.fillText(`OASIS & STONE  ·  ${activeQuote.title}`, 132, 168);

    ctx.fillStyle = posterTheme.muted;
    ctx.font = '400 26px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(dateLabel, W - 132, 168);
    ctx.textAlign = 'left';

    // Top hairline divider
    ctx.beginPath();
    ctx.moveTo(132, 208);
    ctx.lineTo(W - 132, 208);
    ctx.strokeStyle = posterTheme.border;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Opening quotation mark
    ctx.fillStyle = posterTheme.accent;
    ctx.font = '600 120px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('“', 124, 420);

    // Main Quote
    ctx.fillStyle = posterTheme.ink;
    ctx.font = '600 62px "Noto Serif SC", "Cormorant Garamond", Georgia, serif';
    const quoteLines = wrapCanvasText(ctx, activeQuote.quote, W - 264);
    let y = 500;
    for (const line of quoteLines) {
      ctx.fillText(line, 132, y);
      y += 96;
    }

    // Scripture reference
    ctx.fillStyle = posterTheme.accent;
    ctx.font = '500 32px "Noto Serif SC", serif';
    ctx.fillText(`—— ${activeQuote.ref}`, 132, y + 40);

    // Modern interpretation box
    const noteY = 980;
    ctx.beginPath();
    ctx.moveTo(132, noteY);
    ctx.lineTo(W - 132, noteY);
    ctx.strokeStyle = posterTheme.border;
    ctx.stroke();

    ctx.fillStyle = posterTheme.muted;
    ctx.font = '400 32px "Noto Sans SC", "DM Sans", sans-serif';
    const noteLines = wrapCanvasText(ctx, activeQuote.modernNote, W - 264);
    let ny = noteY + 72;
    for (const line of noteLines) {
      ctx.fillText(line, 132, ny);
      ny += 54;
    }

    // Footer emblem
    ctx.fillStyle = posterTheme.muted;
    ctx.font = '500 24px "DM Sans", "Noto Sans SC", sans-serif';
    ctx.fillText(t.posterFooterCanvas, 132, H - 128);

    const dataUrl = canvas.toDataURL('image/png');
    const link = document.createElement('a');
    link.download = `oasis-stone-${dateLabel}.png`;
    link.href = dataUrl;
    link.click();

    setExportTip(true);
    setTimeout(() => setExportTip(false), 2400);
  };

  return (
    <div className="space-y-12">
      {/* Section 1: Daily Wisdom Poster Generator */}
      <section className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:items-center">
        <div className="space-y-5 lg:col-span-5">
          <div>
            <p className="text-xs text-[#D4A373]">{t.eyebrow}</p>
            <h1 className="font-display mt-1 text-3xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
              {t.title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-[#1B263B]/65 dark:text-[#F4F1EA]/65">
              {t.descBefore}{' '}
              <span className="font-mono-tab font-medium">{dailyScripture.totalCount}</span>{' '}
              {t.descAfter}
            </p>
            <p className="font-mono-tab mt-2 text-xs text-[#1B263B]/50 dark:text-[#F4F1EA]/50">
              {t.metaLine(
                String(activeScripture.index).padStart(3, '0'),
                dailyScripture.seenCount,
                dailyScripture.totalCount
              )}
            </p>
          </div>

          <div className="space-y-2">
            <span className="text-xs font-medium text-[#1B263B]/65 dark:text-[#F4F1EA]/65">
              {t.materialLabel}
            </span>
            <div className="grid grid-cols-2 gap-2">
              {POSTER_THEMES.map((themeItem) => {
                const active = posterTheme.id === themeItem.id;
                const themeLabel =
                  locale === 'en' ? POSTER_THEME_EN[themeItem.id] || themeItem.label : themeItem.label;
                return (
                  <button
                    key={themeItem.id}
                    type="button"
                    onClick={() => setPosterTheme(themeItem)}
                    className={`flex min-h-[42px] items-center gap-2.5 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                      active
                        ? 'border-[#D4A373] bg-white text-[#1B263B] shadow-sm dark:bg-[#1B263B] dark:text-[#F4F1EA]'
                        : 'border-[#1B263B]/10 bg-white/60 text-[#1B263B]/75 hover:border-[#D4A373]/50 dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/45 dark:text-[#F4F1EA]/75'
                    }`}
                  >
                    <span
                      className="h-4 w-4 shrink-0 rounded-full border border-black/15"
                      style={{
                        background: `linear-gradient(135deg, ${themeItem.bgStart}, ${themeItem.bgEnd})`,
                      }}
                    />
                    {themeLabel}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 pt-1">
            <button
              type="button"
              onClick={handleExportPoster}
              className="flex min-h-[44px] items-center gap-2 rounded-xl bg-[#1B263B] px-5 text-sm font-semibold text-[#F4F1EA] transition hover:bg-[#253552] dark:bg-[#D4A373] dark:text-[#0D1B2A] dark:hover:bg-[#dfb285] whitespace-nowrap"
            >
              <Download className="h-4 w-4" />
              {t.exportPng}
            </button>
            <button
              type="button"
              onClick={() => dailyScripture.drawNext()}
              className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#1B263B]/15 px-4 text-xs font-medium text-[#1B263B] transition hover:border-[#D4A373] dark:border-[#F4F1EA]/15 dark:text-[#F4F1EA] whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#D4A373]" />
              {t.nextVerse}
            </button>
          </div>
          {exportTip && (
            <p className="text-xs text-[#606C38] dark:text-[#B4C67E]">{t.exportTip}</p>
          )}
        </div>

        {/* Live Poster Preview */}
        <div className="flex justify-center lg:col-span-7">
          <div
            className="flex aspect-[3/4] w-full max-w-[360px] flex-col justify-between rounded-2xl p-6 shadow-xl transition-all duration-300"
            style={{
              background: `linear-gradient(135deg, ${posterTheme.bgStart}, ${posterTheme.bgEnd})`,
              color: posterTheme.ink,
            }}
          >
            <div
              className="flex h-full flex-col justify-between p-5"
              style={{ border: `1px solid ${posterTheme.border}` }}
            >
              <div
                className="flex items-center justify-between pb-3 text-[11px]"
                style={{ borderBottom: `1px solid ${posterTheme.border}` }}
              >
                <span style={{ color: posterTheme.accent }} className="font-medium">
                  Oasis &amp; Stone · {activeQuote.title}
                </span>
                <span style={{ color: posterTheme.muted }} className="font-mono-tab">
                  {dateLabel}
                </span>
              </div>

              <div className="my-auto py-6">
                <span
                  className="font-display block text-5xl leading-none"
                  style={{ color: posterTheme.accent }}
                >
                  “
                </span>
                <p className="font-display mt-1 text-2xl font-semibold leading-snug text-balance">
                  {activeQuote.quote}
                </p>
                <p
                  className="mt-4 text-xs font-medium"
                  style={{ color: posterTheme.accent }}
                >
                  —— {activeQuote.ref}
                </p>
              </div>

              <div
                className="pt-4 text-xs leading-relaxed"
                style={{ borderTop: `1px solid ${posterTheme.border}`, color: posterTheme.muted }}
              >
                <p>{activeQuote.modernNote}</p>
                <p className="mt-3 text-[10px] opacity-75">{t.posterFooterSmall}</p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Hairline Section Divider */}
      <hr className="border-[#1B263B]/10 dark:border-[#F4F1EA]/10" />

      {/* Section 2: 36-Level HD Map Gallery & Knowledge Reader */}
      <section className="space-y-6">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-3xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
              {t.galleryTitle}
            </h2>
            <p className="mt-1 text-sm text-[#1B263B]/65 dark:text-[#F4F1EA]/65">
              {t.gallerySub}
            </p>
          </div>
          <span className="font-mono-tab text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
            {t.unlockedRatio(progress.unlockedMapIds.length, mapLevels.length)}
          </span>
        </div>

        {/* Active Map Featured Reader */}
        <div className="grid grid-cols-1 gap-6 rounded-2xl border border-[#1B263B]/10 bg-white/75 p-4 dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/70 sm:p-6 lg:grid-cols-12 lg:items-stretch">
          <div className="lg:col-span-6">
            <SceneCanvas
              map={activeMap}
              restoration={100}
              interactiveFog={false}
              className="aspect-[16/10] w-full rounded-xl lg:h-full lg:min-h-[340px]"
            >
              <button
                type="button"
                onClick={() => setFullscreenMap(activeMap)}
                className="absolute top-3.5 right-3.5 flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[#0D1B2A]/60 px-3 py-1.5 text-xs font-medium text-[#F4F1EA] backdrop-blur-sm transition hover:bg-[#0D1B2A]/85"
              >
                <Maximize2 className="h-3.5 w-3.5 text-[#D4A373]" />
                {t.fullscreenBtn}
              </button>
              <div className="absolute inset-x-0 bottom-0 p-4 text-[#F4F1EA]">
                <p className="text-xs text-[#E8D5BD]">
                  {activeMap.code} · {activeMapDisp.sourceBook} · {activeMap.era}
                </p>
                <h3 className="font-display mt-0.5 text-2xl font-semibold">
                  {activeMapDisp.title}
                </h3>
              </div>
            </SceneCanvas>
          </div>

          <div className="flex flex-col justify-between lg:col-span-6">
            <div>
              <div className="flex items-center justify-between text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                <span>
                  {activeMapDisp.volumeTitle} · {activeMap.region} · {activeMapDisp.subtitle}
                </span>
                <span className="font-mono-tab shrink-0">
                  {unlockedSet.has(activeMap.id)
                    ? t.restorationPct(progress.mapRestoration[activeMap.id] ?? (activeMap.id === 1 ? 25 : 0))
                    : t.lockedLabel}
                </span>
              </div>

              {/* 3 Reading Pane Tabs */}
              <div className="mt-4 flex items-center gap-1 rounded-lg bg-[#1B263B]/6 p-1 dark:bg-[#0D1B2A]/60">
                {[
                  { id: 'history' as const, label: t.tabHistory },
                  { id: 'psychology' as const, label: t.tabPsychology },
                  { id: 'scripture' as const, label: t.tabScripture },
                ].map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setReadingTab(tab.id)}
                    className={`flex-1 rounded-md px-2.5 py-2 text-xs font-medium transition whitespace-nowrap ${
                      readingTab === tab.id
                        ? 'bg-white text-[#1B263B] shadow-sm dark:bg-[#1B263B] dark:text-[#F4F1EA]'
                        : 'text-[#1B263B]/65 hover:text-[#1B263B] dark:text-[#F4F1EA]/65 dark:hover:text-[#F4F1EA]'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="mt-5 min-h-[168px]">
                {readingTab === 'history' && (
                  <p className="text-[15px] leading-relaxed text-[#1B263B]/85 dark:text-[#F4F1EA]/85">
                    {activeMap.history}
                  </p>
                )}
                {readingTab === 'psychology' && (
                  <p className="text-[15px] leading-relaxed text-[#1B263B]/85 dark:text-[#F4F1EA]/85">
                    {activeMap.psychology}
                  </p>
                )}
                {readingTab === 'scripture' && (
                  <div className="rounded-xl bg-[#F4F1EA] p-5 dark:bg-[#0D1B2A]/65">
                    <p className="font-display text-xl font-medium leading-relaxed text-[#1B263B] dark:text-[#F4F1EA]">
                      “{activeMap.scripture.text}”
                    </p>
                    <p className="mt-3 text-right text-xs font-medium text-[#D4A373]">
                      —— {activeMap.scripture.ref}
                    </p>
                  </div>
                )}
              </div>
            </div>

            <div className="mt-5 border-t border-[#1B263B]/10 pt-3.5 text-xs text-[#1B263B]/65 dark:border-[#F4F1EA]/12 dark:text-[#F4F1EA]/65">
              <strong className="font-semibold text-[#606C38] dark:text-[#B4C67E]">
                {t.keyTakeaway}
              </strong>
              {activeMap.keyTakeaway}
            </div>
          </div>
        </div>

        {/* 3-Volume Filter Tabs */}
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-[#1B263B]/6 p-1 dark:bg-[#0D1B2A]/60">
          {MAP_VOLUMES.map((vol) => {
            const volDisp = getVolumeDisplay(vol, locale);
            const isSelected = activeVolume === vol.id;
            const volMaps = getMapsByVolume(vol.id);
            const cleared = volMaps.filter(
              (m) => (progress.mapRestoration[m.id] ?? (m.id === 1 ? 25 : 0)) >= 100
            ).length;
            return (
              <button
                key={vol.id}
                type="button"
                onClick={() => setActiveVolume(vol.id)}
                className={`flex min-h-[38px] flex-1 items-center justify-center gap-2 rounded-lg px-3 py-1.5 text-xs font-medium transition whitespace-nowrap ${
                  isSelected
                    ? 'bg-white text-[#1B263B] shadow-sm dark:bg-[#1B263B] dark:text-[#F4F1EA]'
                    : 'text-[#1B263B]/65 hover:text-[#1B263B] dark:text-[#F4F1EA]/65 dark:hover:text-[#F4F1EA]'
                }`}
              >
                <span>
                  {volDisp.order} · {volDisp.shortTitle}
                </span>
                <span className="font-mono-tab text-[11px] opacity-65">
                  {cleared}/{volMaps.length}
                </span>
              </button>
            );
          })}
        </div>

        {/* 12 Map Thumbnail Strip (per volume) */}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {visibleMaps.map((m) => {
            const disp = getMapDisplay(m, locale);
            const active = m.id === activeMap.id;
            const isUnlocked = unlockedSet.has(m.id);
            const pct = progress.mapRestoration[m.id] ?? (m.id === 1 ? 25 : 0);
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => onSelectCodexMap(m.id)}
                className={`group overflow-hidden rounded-xl border text-left transition ${
                  active
                    ? 'border-[#D4A373] ring-1 ring-[#D4A373]'
                    : 'border-[#1B263B]/10 hover:border-[#D4A373]/60 dark:border-[#F4F1EA]/10'
                }`}
              >
                <div className="relative aspect-[16/10] w-full overflow-hidden bg-[#1B263B]">
                  <img
                    src={m.imageUrl}
                    alt={disp.title}
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    style={{
                      filter: isUnlocked
                        ? m.imageFilter
                        : `${m.imageFilter} grayscale(0.8) brightness(0.65)`,
                    }}
                  />
                  <div
                    className="pointer-events-none absolute inset-0"
                    style={{ background: m.tintOverlay }}
                  />
                  {!isUnlocked && (
                    <span className="absolute top-1.5 right-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[#0D1B2A]/70 text-[#D4A373]">
                      <Lock className="h-3 w-3" />
                    </span>
                  )}
                </div>
                <div className="bg-white/85 px-2.5 py-2 dark:bg-[#1B263B]/80">
                  <div className="flex items-center justify-between gap-1 text-[10px]">
                    <p className="font-mono-tab truncate text-[#D4A373]">
                      {m.code} · {disp.sourceBook}
                    </p>
                    <span className="font-mono-tab shrink-0 text-[#1B263B]/50 dark:text-[#F4F1EA]/50">
                      {isUnlocked ? `${pct}%` : t.lockedLabel}
                    </span>
                  </div>
                  <p className="truncate text-xs font-medium text-[#1B263B] dark:text-[#F4F1EA]">
                    {disp.title}
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      </section>

      {/* Fullscreen HD Wallpaper Lightbox */}
      {fullscreenMap && (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-[#0D1B2A]/95 p-4 backdrop-blur-md sm:p-8"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex items-center justify-between pb-4 text-[#F4F1EA]">
            <div>
              <p className="text-xs text-[#D4A373]">
                {fullscreenMap.code} · {getMapDisplay(fullscreenMap, locale).sourceBook} ·{' '}
                {fullscreenMap.region}
              </p>
              <h3 className="font-display text-2xl font-semibold">
                {getMapDisplay(fullscreenMap, locale).title}
              </h3>
            </div>
            <button
              type="button"
              onClick={() => setFullscreenMap(null)}
              aria-label={t.closeFullscreenAria}
              className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10 text-[#F4F1EA] transition hover:bg-white/20"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          <div className="min-h-0 flex-1">
            <SceneCanvas
              map={fullscreenMap}
              restoration={100}
              interactiveFog={false}
              className="h-full w-full rounded-2xl"
            >
              <div className="absolute inset-x-0 bottom-0 p-6 text-[#F4F1EA]">
                <p className="font-display max-w-2xl text-xl italic text-[#F4F1EA]/95">
                  “{fullscreenMap.scripture.text}” —— {fullscreenMap.scripture.ref}
                </p>
              </div>
            </SceneCanvas>
          </div>
        </div>
      )}
    </div>
  );
};
