import React, { useEffect, useMemo, useState } from 'react';
import {
  RefreshCw,
  BookHeart,
  ChevronLeft,
  ChevronRight,
  Download,
  Edit3,
  Trash2,
  X,
  Check,
  MapPin,
  Sparkles,
  Image as ImageIcon,
} from 'lucide-react';
import { mapsData } from '../data/mapsData';
import { MOOD_OPTIONS, getMoodMeta } from '../data/journalScriptures';
import type { DailyScriptureController } from '../hooks/useDailyScripture';
import type {
  ExplorerProgress,
  JournalEntry,
  JournalMoodId,
} from '../types';

const STORAGE_JOURNAL_KEY = 'oasis_stone_journal_v1';
const WEEKDAY_LABELS = ['日', '一', '二', '三', '四', '五', '六'];

interface JournalModuleProps {
  progress: ExplorerProgress;
  dailyScripture: DailyScriptureController;
  onAwardInspiration: (amount: number, reason: string) => void;
}

function toDateKey(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function formatReadableDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1);
  return `${y} 年 ${m} 月 ${d} 日 · 星期${WEEKDAY_LABELS[dt.getDay()]}`;
}

function loadEntries(): Record<string, JournalEntry> {
  try {
    const raw = localStorage.getItem(STORAGE_JOURNAL_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, JournalEntry>;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  const lines: string[] = [];
  const paragraphs = text.split('\n');
  for (const para of paragraphs) {
    if (!para) {
      lines.push('');
      continue;
    }
    let cur = '';
    for (const ch of para) {
      const next = cur + ch;
      if (ctx.measureText(next).width > maxWidth && cur.length > 0) {
        lines.push(cur);
        cur = ch;
      } else {
        cur = next;
      }
    }
    if (cur) lines.push(cur);
  }
  return lines;
}

export const JournalModule: React.FC<JournalModuleProps> = ({
  progress,
  dailyScripture,
  onAwardInspiration,
}) => {
  const todayKey = useMemo(() => toDateKey(new Date()), []);
  const currentMap = useMemo(
    () => mapsData.find((m) => m.id === progress.currentMapId) || mapsData[0],
    [progress.currentMapId]
  );
  const currentMapPct = progress.mapRestoration[currentMap.id] ?? (currentMap.id === 1 ? 25 : 0);

  const [entries, setEntries] = useState<Record<string, JournalEntry>>(loadEntries);
  const [editingDateKey, setEditingDateKey] = useState<string>(todayKey);
  const [selectedArchiveKey, setSelectedArchiveKey] = useState<string | null>(() => {
    const initial = loadEntries();
    return initial[toDateKey(new Date())] ? toDateKey(new Date()) : null;
  });

  // Synced scripture from global 700-verse Fisher-Yates zero-repeat queue
  const syncedScripture = dailyScripture.current;

  // Editor state
  const existingForEditing = entries[editingDateKey];
  const [mood, setMood] = useState<JournalMoodId>(
    existingForEditing?.mood || syncedScripture.mood
  );
  const [content, setContent] = useState<string>(existingForEditing?.content || '');
  const [gratitudeLine, setGratitudeLine] = useState<string>(
    existingForEditing?.gratitudeLine || ''
  );

  // Calendar viewport month
  const [calYear, setCalYear] = useState<number>(() => new Date().getFullYear());
  const [calMonth, setCalMonth] = useState<number>(() => new Date().getMonth());

  // Modals & gentle feedback
  const [postcardEntry, setPostcardEntry] = useState<JournalEntry | null>(null);
  const [justAwarded, setJustAwarded] = useState<boolean>(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [confirmDeleteKey, setConfirmDeleteKey] = useState<string | null>(null);
  const [exportSuccess, setExportSuccess] = useState<boolean>(false);

  // Persist entries to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_JOURNAL_KEY, JSON.stringify(entries));
    } catch {
      // Ignore quota errors
    }
  }, [entries]);

  // Keep mood indicator aligned when user switches scripture from Codex tab
  useEffect(() => {
    if (editingDateKey === todayKey && !entries[todayKey]) {
      setMood(syncedScripture.mood);
    }
  }, [syncedScripture.id, syncedScripture.mood, editingDateKey, todayKey, entries]);

  // Day streak / journey day count for the active city badge
  const totalDaysCount = useMemo(() => Object.keys(entries).length, [entries]);
  const mapDayNumber = useMemo(() => {
    const countForMap = Object.values(entries).filter((e) => e.mapId === currentMap.id).length;
    return entries[todayKey]?.mapId === currentMap.id ? Math.max(1, countForMap) : countForMap + 1;
  }, [entries, currentMap.id, todayKey]);

  const moodMeta = useMemo(() => getMoodMeta(mood), [mood]);

  // Active guidance prompt is 100% synced with CodexModule via dailyScripture.current
  const activePrompt = useMemo(
    () => ({
      id: syncedScripture.id,
      index: syncedScripture.index,
      mood: syncedScripture.mood,
      theme: syncedScripture.theme,
      verse: syncedScripture.verse,
      ref: syncedScripture.ref,
      question: syncedScripture.question,
      warmReply: syncedScripture.modernNote,
    }),
    [syncedScripture]
  );

  // Smart mood selection: auto-draw next unseen scripture matching this mood (syncs Codex too!)
  const handleSelectMood = (nextMood: JournalMoodId) => {
    setMood(nextMood);
    if (syncedScripture.mood !== nextMood) {
      dailyScripture.drawNext(nextMood);
    }
  };

  // Switch next unseen scripture without replacement (updates both Journal & Codex!)
  const handleCyclePrompt = () => {
    const next = dailyScripture.drawNext();
    setMood(next.mood);
  };

  // Load any date into the editor
  const loadDateIntoEditor = (dateKey: string) => {
    setEditingDateKey(dateKey);
    const target = entries[dateKey];
    if (target) {
      setMood(target.mood);
      setContent(target.content);
      setGratitudeLine(target.gratitudeLine || '');
    } else {
      setMood(syncedScripture.mood);
      setContent('');
      setGratitudeLine('');
    }
    setConfirmDeleteKey(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  // Seal & save journal entry (+15 inspiration on first seal of that date)
  const handleSealJournal = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = content.trim();
    if (!trimmed) return;

    const alreadyExisted = Boolean(entries[editingDateKey]);
    const alreadyRewarded = Boolean(entries[editingDateKey]?.rewarded);
    const now = Date.now();

    const entry: JournalEntry = {
      dateKey: editingDateKey,
      mood,
      promptId: activePrompt.id,
      verse: activePrompt.verse,
      verseRef: activePrompt.ref,
      question: activePrompt.question,
      content: trimmed,
      gratitudeLine: gratitudeLine.trim() || undefined,
      mapId: entries[editingDateKey]?.mapId ?? currentMap.id,
      mapTitle: entries[editingDateKey]?.mapTitle ?? currentMap.title,
      mapDay: entries[editingDateKey]?.mapDay ?? mapDayNumber,
      createdAt: entries[editingDateKey]?.createdAt ?? now,
      updatedAt: now,
      rewarded: true,
    };

    setEntries((prev) => ({ ...prev, [editingDateKey]: entry }));
    setSelectedArchiveKey(editingDateKey);

    if (!alreadyRewarded) {
      onAwardInspiration(15, '封存心灵手账');
      setJustAwarded(true);
      setSavedNotice('手账已封存 · 奖励 +15 灵感值已入账');
    } else {
      setJustAwarded(false);
      setSavedNotice(alreadyExisted ? '手账修改已保存' : '手账已封存');
    }

    setPostcardEntry(entry);
    setTimeout(() => setSavedNotice(null), 3500);
  };

  const handleDeleteEntry = (dateKey: string) => {
    setEntries((prev) => {
      const next = { ...prev };
      delete next[dateKey];
      return next;
    });
    if (selectedArchiveKey === dateKey) {
      setSelectedArchiveKey(null);
    }
    if (editingDateKey === dateKey) {
      setContent('');
      setGratitudeLine('');
    }
    setConfirmDeleteKey(null);
  };

  // Calendar math
  const calendarCells = useMemo(() => {
    const firstDay = new Date(calYear, calMonth, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(calYear, calMonth + 1, 0).getDate();
    const cells: Array<{ dateKey: string | null; day: number | null }> = [];
    for (let i = 0; i < startWeekday; i++) {
      cells.push({ dateKey: null, day: null });
    }
    for (let day = 1; day <= daysInMonth; day++) {
      const key = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      cells.push({ dateKey: key, day });
    }
    return cells;
  }, [calYear, calMonth]);

  const monthEntryCount = useMemo(() => {
    const prefix = `${calYear}-${String(calMonth + 1).padStart(2, '0')}-`;
    return Object.keys(entries).filter((k) => k.startsWith(prefix)).length;
  }, [entries, calYear, calMonth]);

  const handlePrevMonth = () => {
    if (calMonth === 0) {
      setCalYear((y) => y - 1);
      setCalMonth(11);
    } else {
      setCalMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (calMonth === 11) {
      setCalYear((y) => y + 1);
      setCalMonth(0);
    } else {
      setCalMonth((m) => m + 1);
    }
  };

  const selectedArchiveEntry = selectedArchiveKey ? entries[selectedArchiveKey] : null;

  // Export HD Journal Postcard PNG (1080x1620 portrait for Moments / IG Story)
  const handleDownloadPostcard = (entry: JournalEntry) => {
    const canvas = document.createElement('canvas');
    const W = 1080;
    const H = 1620;
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const entryMood = getMoodMeta(entry.mood);

    // Rich dark night-sky gradient backdrop (#0D1B2A -> #1B263B)
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, '#0D1B2A');
    grad.addColorStop(0.55, '#162436');
    grad.addColorStop(1, '#1E2D3E');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Warm sandstone ambient glow at top
    const glow = ctx.createRadialGradient(W * 0.5, H * 0.14, 20, W * 0.5, H * 0.14, W * 0.65);
    glow.addColorStop(0, 'rgba(212, 163, 115, 0.22)');
    glow.addColorStop(1, 'rgba(212, 163, 115, 0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H * 0.55);

    // Subtle film grain texture
    ctx.fillStyle = 'rgba(244, 241, 234, 0.025)';
    for (let i = 0; i < 4500; i++) {
      ctx.fillRect((i * 173.7) % W, (i * 337.1) % H, 2, 2);
    }

    // Outer double museum hairline border
    ctx.strokeStyle = 'rgba(212, 163, 115, 0.42)';
    ctx.lineWidth = 2;
    ctx.strokeRect(64, 64, W - 128, H - 128);
    ctx.strokeStyle = 'rgba(212, 163, 115, 0.16)';
    ctx.lineWidth = 1;
    ctx.strokeRect(80, 80, W - 160, H - 160);

    // Top metadata line
    ctx.fillStyle = '#D4A373';
    ctx.font = '500 28px "DM Sans", "Noto Sans SC", sans-serif';
    ctx.fillText('OASIS & STONE  ·  心灵手账', 128, 164);

    ctx.fillStyle = 'rgba(244, 241, 234, 0.72)';
    ctx.font = '400 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(entry.dateKey.replace(/-/g, '.'), W - 128, 164);
    ctx.textAlign = 'left';

    // Divider
    ctx.strokeStyle = 'rgba(212, 163, 115, 0.28)';
    ctx.beginPath();
    ctx.moveTo(128, 202);
    ctx.lineTo(W - 128, 202);
    ctx.stroke();

    // City stamp & mood
    ctx.fillStyle = 'rgba(232, 213, 189, 0.85)';
    ctx.font = '400 26px "Noto Sans SC", sans-serif';
    ctx.fillText(
      `${entry.mapTitle}修筑第 ${entry.mapDay} 天  ·  ${entryMood.emoji} ${entryMood.label}`,
      128,
      268
    );

    // Opening serif quote mark
    ctx.fillStyle = 'rgba(212, 163, 115, 0.75)';
    ctx.font = '600 112px "Cormorant Garamond", Georgia, serif';
    ctx.fillText('“', 120, 405);

    // Scripture verse
    ctx.fillStyle = '#F4F1EA';
    ctx.font = '600 46px "Noto Serif SC", "Cormorant Garamond", serif';
    const verseLines = wrapCanvasText(ctx, entry.verse, W - 256).slice(0, 4);
    let y = 465;
    for (const line of verseLines) {
      ctx.fillText(line, 128, y);
      y += 74;
    }

    ctx.fillStyle = '#D4A373';
    ctx.font = '500 28px "Noto Serif SC", serif';
    ctx.fillText(`—— ${entry.verseRef}`, 128, y + 24);

    // Journal content frosted panel
    const cardTop = Math.max(740, y + 92);
    const cardH = H - cardTop - 220;
    ctx.fillStyle = 'rgba(244, 241, 234, 0.05)';
    ctx.fillRect(128, cardTop, W - 256, cardH);
    ctx.strokeStyle = 'rgba(212, 163, 115, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.strokeRect(128, cardTop, W - 256, cardH);

    ctx.fillStyle = 'rgba(212, 163, 115, 0.9)';
    ctx.font = '500 24px "Noto Sans SC", sans-serif';
    ctx.fillText('今日随笔', 172, cardTop + 56);

    ctx.fillStyle = 'rgba(244, 241, 234, 0.9)';
    ctx.font = '400 32px "Noto Sans SC", "DM Sans", sans-serif';
    const bodyLines = wrapCanvasText(ctx, entry.content, W - 344);
    const maxBodyLines = Math.floor((cardH - 140) / 54);
    let by = cardTop + 118;
    for (let i = 0; i < Math.min(bodyLines.length, maxBodyLines); i++) {
      let line = bodyLines[i];
      if (i === maxBodyLines - 1 && bodyLines.length > maxBodyLines) {
        line = `${line.slice(0, -1)}…`;
      }
      ctx.fillText(line, 172, by);
      by += 54;
    }

    if (entry.gratitudeLine) {
      ctx.fillStyle = '#E8D5BD';
      ctx.font = '400 26px "Noto Serif SC", serif';
      const gLines = wrapCanvasText(ctx, `感恩 / 祷告：${entry.gratitudeLine}`, W - 344).slice(0, 2);
      let gy = cardTop + cardH - (gLines.length === 2 ? 78 : 42);
      for (const gl of gLines) {
        ctx.fillText(gl, 172, gy);
        gy += 38;
      }
    }

    // Footer
    ctx.fillStyle = 'rgba(244, 241, 234, 0.52)';
    ctx.font = '400 24px "DM Sans", "Noto Sans SC", sans-serif';
    ctx.fillText('绿洲与磐石 · 经文引导心灵手账', 128, H - 122);

    ctx.textAlign = 'right';
    ctx.fillStyle = '#D4A373';
    ctx.fillText(formatReadableDate(entry.dateKey), W - 128, H - 122);
    ctx.textAlign = 'left';

    const link = document.createElement('a');
    link.download = `oasis-journal-${entry.dateKey}.png`;
    link.href = canvas.toDataURL('image/png');
    link.click();

    setExportSuccess(true);
    setTimeout(() => setExportSuccess(false), 2400);
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      {/* 1. 顶部【今日经文引导卡】(Scripture Guidance Header) */}
      <section className="relative overflow-hidden rounded-2xl border border-[#D4A373]/30 bg-[#1B263B] text-[#F4F1EA] shadow-md">
        {/* Cinematic blurred artwork backdrop using active map HD image */}
        <img
          src={currentMap.imageUrl}
          alt=""
          aria-hidden="true"
          referrerPolicy="no-referrer"
          className="pointer-events-none absolute inset-0 h-full w-full scale-105 object-cover opacity-25 blur-[2px]"
          style={{ filter: `${currentMap.imageFilter} brightness(0.65)` }}
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-gradient-to-br from-[#0D1B2A]/92 via-[#1B263B]/82 to-[#2C241B]/80"
        />

        <div className="relative p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#E8D5BD]">
              <BookHeart className="h-4 w-4 shrink-0 text-[#D4A373]" />
              <span>今日同步经文</span>
              <span aria-hidden="true" className="opacity-45">·</span>
              <span>{activePrompt.theme}</span>
              <span aria-hidden="true" className="opacity-45">·</span>
              <span className="font-mono-tab opacity-80">
                #{String(activePrompt.index).padStart(3, '0')} / {dailyScripture.totalCount}
              </span>
              <span aria-hidden="true" className="hidden opacity-45 sm:inline">·</span>
              <span className="hidden text-[#F4F1EA]/65 sm:inline">
                与灵感图鉴联动 · 365天零重复
              </span>
            </div>

            <button
              type="button"
              onClick={handleCyclePrompt}
              className="flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#D4A373]/35 bg-[#0D1B2A]/45 px-3 py-1.5 text-xs font-medium text-[#F4F1EA] backdrop-blur-sm transition hover:border-[#D4A373] hover:bg-[#0D1B2A]/75 whitespace-nowrap"
            >
              <RefreshCw className="h-3.5 w-3.5 text-[#D4A373]" />
              切换下一句
            </button>
          </div>

          <blockquote className="mt-6">
            <p className="font-display text-2xl font-semibold leading-snug tracking-tight text-[#F4F1EA] text-balance sm:text-3xl">
              “{activePrompt.verse}”
            </p>
            <footer className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[#D4A373]">
                —— {activePrompt.ref}（和合本）
              </span>
              <span className="font-mono-tab text-[#F4F1EA]/50">
                已阅 {dailyScripture.seenCount} / {dailyScripture.totalCount} · 剩余未读 {dailyScripture.remainingCount} 句
              </span>
            </footer>
          </blockquote>

          {/* Today's 1-to-1 matched dream / reflection prompt question */}
          <div className="mt-6 border-t border-[#F4F1EA]/12 pt-5">
            <p className="text-xs font-medium text-[#D4A373]">今日梦想 / 默想引导问题</p>
            <p className="mt-1.5 text-[15px] leading-relaxed text-[#F4F1EA]/92">
              {activePrompt.question}
            </p>
            <p className="mt-2 text-xs text-[#E8D5BD]/75">
              {activePrompt.warmReply}
            </p>
          </div>
        </div>
      </section>

      {/* 2. 情绪与状态选择器 (Mood & Focus Tag) */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
            此刻的心情与状态
          </h2>
          <p className="text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
            切换心情将自动为你匹配契合的经文与暖心回应
          </p>
        </div>

        <div className="flex flex-wrap gap-2.5" role="radiogroup" aria-label="心情选择">
          {MOOD_OPTIONS.map((opt) => {
            const active = mood === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => handleSelectMood(opt.id)}
                className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-4 py-2 text-xs font-medium transition active:scale-[0.98] whitespace-nowrap ${
                  active
                    ? 'border-[#D4A373] bg-[#1B263B] text-[#F4F1EA] shadow-sm dark:bg-[#D4A373] dark:text-[#0D1B2A]'
                    : 'border-[#1B263B]/12 bg-white/75 text-[#1B263B]/80 hover:border-[#D4A373]/60 hover:bg-white dark:border-[#F4F1EA]/12 dark:bg-[#1B263B]/65 dark:text-[#F4F1EA]/85 dark:hover:bg-[#1B263B]'
                }`}
              >
                <span aria-hidden="true" className="text-sm leading-none">
                  {opt.emoji}
                </span>
                <span>{opt.label}</span>
              </button>
            );
          })}
        </div>

        <p className="text-xs leading-relaxed text-[#606C38] dark:text-[#C5D19B]">
          {moodMeta.warmIntro}
        </p>
      </section>

      {/* 3. 沉浸式日记书写区 (Guided Journal Editor) */}
      <section>
        <form
          onSubmit={handleSealJournal}
          className="rounded-2xl border border-[#D4A373]/35 bg-white/80 p-5 shadow-sm backdrop-blur-md dark:border-[#D4A373]/28 dark:bg-[#1B263B]/75 sm:p-7"
        >
          {/* Date + Active Ancient City Progress Row */}
          <div className="flex flex-col gap-2 border-b border-[#1B263B]/10 pb-4 dark:border-[#F4F1EA]/12 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="flex items-center gap-2.5">
                <span className="font-mono-tab text-sm font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                  {formatReadableDate(editingDateKey)}
                </span>
                {editingDateKey !== todayKey && (
                  <button
                    type="button"
                    onClick={() => loadDateIntoEditor(todayKey)}
                    className="text-xs font-medium text-[#D4A373] hover:underline"
                  >
                    回到今天
                  </button>
                )}
              </div>
              <p className="mt-1 flex items-center gap-1.5 text-xs text-[#1B263B]/60 dark:text-[#E8D5BD]/75">
                <MapPin className="h-3.5 w-3.5 shrink-0 text-[#D4A373]" />
                <span>
                  {currentMap.title}修筑第 {mapDayNumber} 天 · 修复度 {currentMapPct}%
                </span>
              </p>
            </div>

            <div className="text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/60">
              {entries[editingDateKey]?.rewarded ? (
                <span className="inline-flex items-center gap-1 text-[#606C38] dark:text-[#B4C67E]">
                  <Check className="h-3.5 w-3.5" />
                  本日已封存（可随时修订）
                </span>
              ) : (
                <span>
                  首次封存奖励 <strong className="font-mono-tab text-[#D4A373]">+15 灵感值</strong>
                </span>
              )}
            </div>
          </div>

          {/* Main Reflection Textarea */}
          <div className="mt-5">
            <label htmlFor="journal-body" className="sr-only">
              今日心灵手账正文
            </label>
            <textarea
              id="journal-body"
              rows={7}
              maxLength={2000}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={moodMeta.placeholder}
              className="w-full resize-y rounded-xl border border-[#1B263B]/10 bg-[#F4F1EA]/55 p-4 text-[15px] leading-relaxed text-[#1B263B] placeholder:text-[#1B263B]/38 focus:border-[#D4A373] focus:outline-none dark:border-[#F4F1EA]/10 dark:bg-[#0D1B2A]/55 dark:text-[#F4F1EA] dark:placeholder:text-[#F4F1EA]/35"
            />
          </div>

          {/* Optional one-line prayer / gratitude anchor */}
          <div className="mt-3.5">
            <label
              htmlFor="journal-gratitude"
              className="block text-xs font-medium text-[#1B263B]/60 dark:text-[#F4F1EA]/65"
            >
              一句感恩 / 祷告事项（选填）
            </label>
            <input
              id="journal-gratitude"
              type="text"
              maxLength={140}
              value={gratitudeLine}
              onChange={(e) => setGratitudeLine(e.target.value)}
              placeholder="例如：感谢室友带回的热豆浆；盼望明天的早八复习保持平静…"
              className="mt-1.5 min-h-[44px] w-full rounded-xl border border-[#1B263B]/10 bg-[#F4F1EA]/55 px-4 text-sm text-[#1B263B] placeholder:text-[#1B263B]/38 focus:border-[#D4A373] focus:outline-none dark:border-[#F4F1EA]/10 dark:bg-[#0D1B2A]/55 dark:text-[#F4F1EA] dark:placeholder:text-[#F4F1EA]/35"
            />
          </div>

          {/* Editor Footer Actions */}
          <div className="mt-5 flex flex-col gap-3 border-t border-[#1B263B]/10 pt-4 dark:border-[#F4F1EA]/12 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-3 text-xs text-[#1B263B]/50 dark:text-[#F4F1EA]/55">
              <span className="font-mono-tab">{content.length} / 2000 字</span>
              <span aria-hidden="true">·</span>
              <span>仅存于本机浏览器</span>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {entries[editingDateKey] && (
                <button
                  type="button"
                  onClick={() => {
                    setJustAwarded(false);
                    setPostcardEntry(entries[editingDateKey]);
                  }}
                  className="flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[#1B263B]/15 px-4 text-xs font-medium text-[#1B263B] transition hover:border-[#D4A373] dark:border-[#F4F1EA]/15 dark:text-[#F4F1EA] whitespace-nowrap"
                >
                  <ImageIcon className="h-4 w-4 text-[#D4A373]" />
                  查看明信片
                </button>
              )}

              <button
                type="submit"
                disabled={!content.trim()}
                className="flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#D4A373] px-6 text-sm font-semibold text-[#0D1B2A] shadow-sm transition hover:bg-[#dfb285] active:scale-[0.98] disabled:opacity-45 whitespace-nowrap"
              >
                <Sparkles className="h-4 w-4" />
                {entries[editingDateKey] ? '更新并封存手账' : '封存今日手账'}
              </button>
            </div>
          </div>

          {savedNotice && (
            <p className="mt-3 text-xs font-medium text-[#606C38] dark:text-[#B4C67E]">
              {savedNotice}
            </p>
          )}
        </form>
      </section>

      {/* 4. 时光月历视图与历史回顾 (Calendar & Archive View) */}
      <section className="space-y-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="font-display text-2xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
              时光月历与历史回顾
            </h2>
            <p className="mt-0.5 text-xs text-[#1B263B]/60 dark:text-[#F4F1EA]/60">
              点亮的暖金星光代表你曾安静记录的日子 · 累计手账{' '}
              <span className="font-mono-tab font-semibold text-[#D4A373]">{totalDaysCount}</span> 篇
            </p>
          </div>
          <span className="font-mono-tab text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
            本月已记录 {monthEntryCount} 天
          </span>
        </div>

        <div className="rounded-2xl border border-[#1B263B]/10 bg-white/75 p-5 dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/70 sm:p-6">
          {/* Month Controls */}
          <div className="mb-4 flex items-center justify-between">
            <button
              type="button"
              onClick={handlePrevMonth}
              aria-label="上个月"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#1B263B]/10 text-[#1B263B]/75 transition hover:border-[#D4A373] dark:border-[#F4F1EA]/12 dark:text-[#F4F1EA]/80"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>

            <h3 className="font-display text-xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
              <span className="font-mono-tab">{calYear}</span> 年{' '}
              <span className="font-mono-tab">{calMonth + 1}</span> 月
            </h3>

            <button
              type="button"
              onClick={handleNextMonth}
              aria-label="下个月"
              className="flex h-10 w-10 items-center justify-center rounded-lg border border-[#1B263B]/10 text-[#1B263B]/75 transition hover:border-[#D4A373] dark:border-[#F4F1EA]/12 dark:text-[#F4F1EA]/80"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          {/* Weekday Headers */}
          <div className="grid grid-cols-7 text-center text-[11px] font-medium text-[#1B263B]/45 dark:text-[#F4F1EA]/45">
            {WEEKDAY_LABELS.map((w) => (
              <div key={w} className="py-1.5">
                {w}
              </div>
            ))}
          </div>

          {/* Day Grid */}
          <div className="mt-1 grid grid-cols-7 gap-1.5">
            {calendarCells.map((cell, idx) => {
              if (!cell.dateKey || cell.day === null) {
                return <div key={`empty-${idx}`} className="h-12 sm:h-14" />;
              }
              const entry = entries[cell.dateKey];
              const isToday = cell.dateKey === todayKey;
              const isSelected = cell.dateKey === selectedArchiveKey;
              const isFuture = cell.dateKey > todayKey;
              const entryMood = entry ? getMoodMeta(entry.mood) : null;

              return (
                <button
                  key={cell.dateKey}
                  type="button"
                  disabled={isFuture}
                  onClick={() => {
                    if (entry) {
                      setSelectedArchiveKey(isSelected ? null : cell.dateKey);
                      setConfirmDeleteKey(null);
                    } else if (!isFuture) {
                      setSelectedArchiveKey(cell.dateKey);
                      setConfirmDeleteKey(null);
                    }
                  }}
                  className={`relative flex h-12 flex-col items-center justify-center rounded-xl border text-xs transition sm:h-14 ${
                    isSelected
                      ? 'border-[#D4A373] bg-[#D4A373]/18 font-semibold text-[#1B263B] dark:text-[#F4F1EA]'
                      : entry
                        ? 'border-[#D4A373]/30 bg-[#F4F1EA]/85 font-medium text-[#1B263B] hover:border-[#D4A373] dark:bg-[#0D1B2A]/65 dark:text-[#F4F1EA]'
                        : isToday
                          ? 'border-[#1B263B]/30 bg-transparent font-semibold text-[#1B263B] dark:border-[#F4F1EA]/30 dark:text-[#F4F1EA]'
                          : 'border-transparent text-[#1B263B]/65 hover:bg-[#1B263B]/5 dark:text-[#F4F1EA]/65 dark:hover:bg-[#F4F1EA]/8'
                  } disabled:cursor-not-allowed disabled:opacity-25`}
                >
                  <span className="font-mono-tab">{cell.day}</span>
                  {entry && entryMood ? (
                    <span
                      title={`${entryMood.label} · 已记录`}
                      className="mt-1 h-1.5 w-1.5 rounded-full shadow-[0_0_6px_rgba(212,163,115,0.9)]"
                      style={{ backgroundColor: entryMood.dotColor }}
                    />
                  ) : isToday ? (
                    <span className="mt-1 text-[9px] leading-none text-[#D4A373]">今</span>
                  ) : (
                    <span className="mt-1 h-1.5 w-1.5" />
                  )}
                </button>
              );
            })}
          </div>
        </div>

        {/* Expanded Historical Entry Reader */}
        {selectedArchiveKey && (
          <div className="rounded-2xl border border-[#D4A373]/30 bg-white/85 p-5 shadow-sm dark:border-[#D4A373]/25 dark:bg-[#1B263B]/80 sm:p-6">
            {selectedArchiveEntry ? (
              <div className="space-y-4">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#1B263B]/10 pb-3.5 dark:border-[#F4F1EA]/12">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs text-[#1B263B]/65 dark:text-[#F4F1EA]/70">
                      <span className="font-mono-tab font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                        {formatReadableDate(selectedArchiveEntry.dateKey)}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>
                        {getMoodMeta(selectedArchiveEntry.mood).emoji}{' '}
                        {getMoodMeta(selectedArchiveEntry.mood).label}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="text-[#D4A373]">
                        {selectedArchiveEntry.mapTitle}第 {selectedArchiveEntry.mapDay} 天
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setJustAwarded(false);
                        setPostcardEntry(selectedArchiveEntry);
                      }}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#1B263B]/75 transition hover:bg-[#1B263B]/6 dark:text-[#F4F1EA]/80 dark:hover:bg-[#F4F1EA]/10"
                    >
                      <ImageIcon className="h-3.5 w-3.5 text-[#D4A373]" />
                      明信片
                    </button>
                    <button
                      type="button"
                      onClick={() => loadDateIntoEditor(selectedArchiveEntry.dateKey)}
                      className="flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#1B263B]/75 transition hover:bg-[#1B263B]/6 dark:text-[#F4F1EA]/80 dark:hover:bg-[#F4F1EA]/10"
                    >
                      <Edit3 className="h-3.5 w-3.5" />
                      编辑
                    </button>

                    {confirmDeleteKey === selectedArchiveEntry.dateKey ? (
                      <button
                        type="button"
                        onClick={() => handleDeleteEntry(selectedArchiveEntry.dateKey)}
                        className="flex min-h-[36px] items-center rounded-lg bg-[#B55442] px-3 text-xs font-semibold text-white"
                      >
                        确认删除
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteKey(selectedArchiveEntry.dateKey)}
                        className="flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-[#B55442] transition hover:bg-[#B55442]/10 dark:text-[#E59283]"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        删除
                      </button>
                    )}
                  </div>
                </div>

                {/* Scripture Quote of That Day */}
                <div className="rounded-xl bg-[#F4F1EA]/85 p-4 dark:bg-[#0D1B2A]/65">
                  <p className="font-display text-lg font-medium leading-relaxed text-[#1B263B] dark:text-[#F4F1EA]">
                    “{selectedArchiveEntry.verse}”
                  </p>
                  <p className="mt-1.5 text-right text-xs text-[#D4A373]">
                    —— {selectedArchiveEntry.verseRef}
                  </p>
                </div>

                {/* Journal Content */}
                <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-[#1B263B]/88 dark:text-[#F4F1EA]/88">
                  {selectedArchiveEntry.content}
                </p>

                {selectedArchiveEntry.gratitudeLine && (
                  <p className="border-t border-[#1B263B]/10 pt-3 text-xs text-[#606C38] dark:border-[#F4F1EA]/12 dark:text-[#C5D19B]">
                    感恩 / 祷告：{selectedArchiveEntry.gratitudeLine}
                  </p>
                )}
              </div>
            ) : (
              <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
                <div>
                  <p className="font-mono-tab text-xs font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
                    {formatReadableDate(selectedArchiveKey)}
                  </p>
                  <p className="mt-1 text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                    这一天还没有留下手账记录。
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => loadDateIntoEditor(selectedArchiveKey)}
                  className="min-h-[40px] rounded-xl bg-[#1B263B] px-4 text-xs font-semibold text-[#F4F1EA] transition hover:bg-[#253552] dark:bg-[#D4A373] dark:text-[#0D1B2A]"
                >
                  补记这一天的手账
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      {/* 今日经文日记明信片 Preview & Download Modal */}
      {postcardEntry && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#0D1B2A]/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl border border-[#D4A373]/35 bg-[#0D1B2A] text-[#F4F1EA] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[#F4F1EA]/10 px-5 py-3.5">
              <div>
                <p className="text-xs font-semibold text-[#D4A373]">
                  {justAwarded ? '封存成功 · 已奖励 +15 灵感值' : '今日经文日记明信片'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPostcardEntry(null)}
                aria-label="关闭明信片"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-[#F4F1EA]/70 hover:bg-white/10 hover:text-[#F4F1EA]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Postcard Visual Preview */}
            <div className="oasis-scroll overflow-y-auto p-5">
              <div className="rounded-xl border border-[#D4A373]/40 bg-gradient-to-br from-[#0D1B2A] via-[#162436] to-[#1E2D3E] p-5 shadow-inner">
                <div className="flex items-center justify-between border-b border-[#D4A373]/25 pb-2.5 text-[11px]">
                  <span className="font-medium text-[#D4A373]">Oasis &amp; Stone · 心灵手账</span>
                  <span className="font-mono-tab text-[#F4F1EA]/65">
                    {postcardEntry.dateKey.replace(/-/g, '.')}
                  </span>
                </div>

                <p className="mt-3 text-[11px] text-[#E8D5BD]/80">
                  {postcardEntry.mapTitle}修筑第 {postcardEntry.mapDay} 天 ·{' '}
                  {getMoodMeta(postcardEntry.mood).emoji} {getMoodMeta(postcardEntry.mood).label}
                </p>

                <div className="mt-4">
                  <span className="font-display block text-4xl leading-none text-[#D4A373]/75">
                    “
                  </span>
                  <p className="font-display -mt-1 text-lg font-semibold leading-snug text-[#F4F1EA]">
                    {postcardEntry.verse}
                  </p>
                  <p className="mt-2 text-right text-[11px] text-[#D4A373]">
                    —— {postcardEntry.verseRef}
                  </p>
                </div>

                <div className="mt-4 rounded-lg border border-[#D4A373]/20 bg-[#F4F1EA]/[0.05] p-3.5">
                  <p className="text-[10px] font-medium text-[#D4A373]">今日随笔</p>
                  <p className="mt-1.5 line-clamp-6 whitespace-pre-wrap text-xs leading-relaxed text-[#F4F1EA]/90">
                    {postcardEntry.content}
                  </p>
                  {postcardEntry.gratitudeLine && (
                    <p className="mt-2.5 border-t border-[#F4F1EA]/10 pt-2 text-[11px] text-[#E8D5BD]">
                      感恩 / 祷告：{postcardEntry.gratitudeLine}
                    </p>
                  )}
                </div>

                <div className="mt-4 flex items-center justify-between text-[10px] text-[#F4F1EA]/45">
                  <span>绿洲与磐石</span>
                  <span>{formatReadableDate(postcardEntry.dateKey)}</span>
                </div>
              </div>

              {exportSuccess && (
                <p className="mt-3 text-center text-xs text-[#C5D19B]">
                  高清明信片（1080×1620 PNG）已开始下载。
                </p>
              )}
            </div>

            <div className="flex items-center gap-2.5 border-t border-[#F4F1EA]/10 px-5 py-4">
              <button
                type="button"
                onClick={() => handleDownloadPostcard(postcardEntry)}
                className="flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#D4A373] px-4 text-xs font-semibold text-[#0D1B2A] transition hover:bg-[#dfb285]"
              >
                <Download className="h-4 w-4" />
                保存高清明信片 PNG
              </button>
              <button
                type="button"
                onClick={() => setPostcardEntry(null)}
                className="min-h-[44px] rounded-xl border border-[#F4F1EA]/18 px-4 text-xs font-medium text-[#F4F1EA]/85 hover:bg-white/10"
              >
                完成
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
