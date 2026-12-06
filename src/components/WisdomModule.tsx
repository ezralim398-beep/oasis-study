import React, { useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, RotateCcw, Award } from 'lucide-react';
import { wisdomCards } from '../data/wisdomCards';
import { UI_DICT, type UiLocale } from '../i18n/uiDictionary';
import type { ExplorerProgress, WisdomChoiceOption } from '../types';

interface WisdomModuleProps {
  locale: UiLocale;
  progress: ExplorerProgress;
  onDecision: (delta: { principle: number; empathy: number; wisdom: number }) => { bonusAwarded: boolean };
}

const STORAGE_SEEN_CARDS_KEY = 'oasis_stone_seen_wisdom_v1';

function shuffleIndices(indices: number[]): number[] {
  const arr = [...indices];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function loadSeenCardIds(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_SEEN_CARDS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

function saveSeenCardIds(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_SEEN_CARDS_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage errors
  }
}

function buildInitialDeckOrder(seenIds: string[]): number[] {
  const seenSet = new Set(seenIds);
  const unseen: number[] = [];
  const seen: number[] = [];
  wisdomCards.forEach((c, idx) => {
    if (seenSet.has(c.id)) seen.push(idx);
    else unseen.push(idx);
  });
  return [...shuffleIndices(unseen), ...shuffleIndices(seen)];
}

export const WisdomModule: React.FC<WisdomModuleProps> = ({ locale, progress, onDecision }) => {
  const t = UI_DICT[locale].wisdom;
  const [seenIds, setSeenIds] = useState<string[]>(loadSeenCardIds);
  const [deckOrder, setDeckOrder] = useState<number[]>(() => buildInitialDeckOrder(loadSeenCardIds()));
  const [deckPos, setDeckPos] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [isDragging, setIsDragging] = useState(false);
  const [flyDir, setFlyDir] = useState<'left' | 'right' | null>(null);
  const [review, setReview] = useState<{
    cardTitle: string;
    chosen: WisdomChoiceOption;
    side: 'left' | 'right';
    bonusAwarded: boolean;
  } | null>(null);

  const startXRef = useRef<number | null>(null);
  const activeCard = useMemo(
    () => wisdomCards[deckOrder[deckPos % deckOrder.length] ?? 0] || wisdomCards[0],
    [deckOrder, deckPos]
  );

  const cycleProgress = progress.wisdomCount % 5;

  const commitChoice = (side: 'left' | 'right') => {
    if (flyDir || review) return;
    const chosen = side === 'left' ? activeCard.left : activeCard.right;
    setFlyDir(side);
    setDragX(side === 'left' ? -320 : 320);

    setTimeout(() => {
      const { bonusAwarded } = onDecision(chosen.delta);
      setSeenIds((prev) => {
        if (prev.includes(activeCard.id)) return prev;
        const next = prev.length + 1 >= wisdomCards.length ? [activeCard.id] : [...prev, activeCard.id];
        saveSeenCardIds(next);
        return next;
      });
      setReview({
        cardTitle: activeCard.title,
        chosen,
        side,
        bonusAwarded,
      });
      setFlyDir(null);
      setDragX(0);
    }, 220);
  };

  const advanceCard = () => {
    setDeckPos((pos) => {
      if (pos + 1 >= deckOrder.length) {
        setDeckOrder(buildInitialDeckOrder(seenIds));
        return 0;
      }
      return pos + 1;
    });
  };

  const handleNextCard = () => {
    setReview(null);
    advanceCard();
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (review || flyDir) return;
    startXRef.current = e.clientX;
    setIsDragging(true);
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isDragging || startXRef.current === null) return;
    const dx = e.clientX - startXRef.current;
    setDragX(Math.max(-220, Math.min(220, dx)));
  };

  const handlePointerUp = () => {
    if (!isDragging) return;
    setIsDragging(false);
    startXRef.current = null;
    if (dragX < -78) {
      commitChoice('left');
    } else if (dragX > 78) {
      commitChoice('right');
    } else {
      setDragX(0);
    }
  };

  const tiltDeg = dragX * 0.045;
  const leftOpacity = Math.min(1, Math.max(0, -dragX / 90));
  const rightOpacity = Math.min(1, Math.max(0, dragX / 90));

  const formatDelta = (val: number) => (val > 0 ? `+${val}` : `${val}`);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      {/* Header & Three Core Attribute Gauges */}
      <section className="space-y-5">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h1 className="font-display text-3xl font-semibold text-[#1B263B] dark:text-[#F4F1EA]">
              {t.title}
            </h1>
            <p className="mt-1 text-sm text-[#1B263B]/65 dark:text-[#F4F1EA]/65">
              {t.subtitle}
            </p>
          </div>
          <div className="text-xs text-[#1B263B]/60 dark:text-[#F4F1EA]/65">
            {t.rewardPrefix} <span className="font-mono-tab font-semibold text-[#D4A373]">{t.rewardAmount}</span>
            <span aria-hidden="true"> · </span>
            {t.roundLabel} <span className="font-mono-tab font-semibold">{cycleProgress}/5</span>
          </div>
        </div>

        {/* 3 Attribute Gauges */}
        <div className="grid grid-cols-3 gap-4 rounded-2xl border border-[#1B263B]/10 bg-white/75 p-4 dark:border-[#F4F1EA]/10 dark:bg-[#1B263B]/70 sm:p-5">
          {[
            { label: t.statPrinciple, value: progress.stats.principle, color: 'bg-[#1B263B] dark:bg-[#F4F1EA]' },
            { label: t.statEmpathy, value: progress.stats.empathy, color: 'bg-[#606C38]' },
            { label: t.statWisdom, value: progress.stats.wisdom, color: 'bg-[#D4A373]' },
          ].map((stat) => (
            <div key={stat.label}>
              <div className="flex items-center justify-between text-xs">
                <span className="font-medium text-[#1B263B] dark:text-[#F4F1EA]">{stat.label}</span>
                <span className="font-mono-tab text-[#1B263B]/65 dark:text-[#F4F1EA]/65">{stat.value}</span>
              </div>
              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#1B263B]/10 dark:bg-[#0D1B2A]/60">
                <div
                  className={`h-full rounded-full transition-all duration-500 ease-out ${stat.color}`}
                  style={{ width: `${Math.max(4, Math.min(100, stat.value))}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Main Card Arena */}
      <section className="flex flex-col items-center">
        {!review ? (
          <div className="w-full max-w-md space-y-5">
            <div className="relative min-h-[390px] w-full">
              {/* Subtle stacked next card silhouette */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-3 top-3 bottom-0 rounded-2xl border border-[#1B263B]/10 bg-[#EDE8DD] dark:border-[#F4F1EA]/10 dark:bg-[#152236]"
              />

              {/* Interactive swipeable active card */}
              <div
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                style={{
                  transform: `translate3d(${dragX}px, 0, 0) rotate(${tiltDeg.toFixed(2)}deg)`,
                  opacity: flyDir ? 0 : 1,
                  transition: isDragging
                    ? 'none'
                    : 'transform 220ms cubic-bezier(0.16, 1, 0.3, 1), opacity 200ms ease',
                  touchAction: 'pan-y',
                }}
                className="relative flex min-h-[380px] cursor-grab flex-col justify-between rounded-2xl border border-[#1B263B]/12 bg-white p-6 shadow-md active:cursor-grabbing dark:border-[#F4F1EA]/14 dark:bg-[#1B263B] sm:p-7"
              >
                {/* Live swipe choice hint overlay */}
                {leftOpacity > 0.08 && (
                  <div
                    style={{ opacity: leftOpacity }}
                    className="pointer-events-none absolute inset-x-5 top-5 rounded-xl bg-[#1B263B] px-4 py-2.5 text-center text-sm font-semibold text-[#F4F1EA] dark:bg-[#0D1B2A]"
                  >
                    ← {activeCard.left.label}
                  </div>
                )}
                {rightOpacity > 0.08 && (
                  <div
                    style={{ opacity: rightOpacity }}
                    className="pointer-events-none absolute inset-x-5 top-5 rounded-xl bg-[#D4A373] px-4 py-2.5 text-center text-sm font-semibold text-[#0D1B2A]"
                  >
                    {activeCard.right.label} →
                  </div>
                )}

                <div>
                  <div className="flex items-center justify-between text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
                    <span>{activeCard.category}</span>
                    <span className="font-mono-tab">
                      {String(seenIds.length).padStart(3, '0')} / {wisdomCards.length}
                    </span>
                  </div>

                  <h2 className="font-display mt-4 text-3xl font-semibold leading-snug text-[#1B263B] text-balance dark:text-[#F4F1EA]">
                    {activeCard.title}
                  </h2>

                  <p className="mt-4 text-[15px] leading-relaxed text-[#1B263B]/80 dark:text-[#F4F1EA]/82">
                    {activeCard.scenario}
                  </p>
                </div>

                <div className="mt-8 flex items-center justify-between border-t border-[#1B263B]/10 pt-4 text-xs text-[#1B263B]/50 dark:border-[#F4F1EA]/12 dark:text-[#F4F1EA]/50">
                  <span>{t.swipeLeft}{activeCard.left.shortHint}</span>
                  <span>{t.swipeRight}{activeCard.right.shortHint}</span>
                </div>
              </div>
            </div>

            {/* Accessible Decision Buttons */}
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => commitChoice('left')}
                className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl border border-[#1B263B]/18 bg-white/80 px-4 py-3 text-sm font-medium text-[#1B263B] transition hover:bg-[#1B263B] hover:text-[#F4F1EA] active:scale-[0.98] dark:border-[#F4F1EA]/18 dark:bg-[#1B263B]/70 dark:text-[#F4F1EA] dark:hover:bg-[#0D1B2A]"
              >
                <ArrowLeft className="h-4 w-4 shrink-0" />
                <span className="truncate">{activeCard.left.label}</span>
              </button>
              <button
                type="button"
                onClick={() => commitChoice('right')}
                className="flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-[#D4A373] px-4 py-3 text-sm font-semibold text-[#0D1B2A] transition hover:bg-[#dfb285] active:scale-[0.98]"
              >
                <span className="truncate">{activeCard.right.label}</span>
                <ArrowRight className="h-4 w-4 shrink-0" />
              </button>
            </div>

            <div className="flex justify-center">
              <button
                type="button"
                onClick={advanceCard}
                className="flex items-center gap-1.5 text-xs text-[#1B263B]/50 hover:text-[#1B263B] dark:text-[#F4F1EA]/50 dark:hover:text-[#F4F1EA]"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.shuffleCard}
              </button>
            </div>
          </div>
        ) : (
          /* Post-Decision Wisdom & Psychology Reflection Card */
          <div className="w-full max-w-lg rounded-2xl border border-[#1B263B]/12 bg-white p-6 shadow-md dark:border-[#F4F1EA]/14 dark:bg-[#1B263B] sm:p-8">
            <div className="flex items-center justify-between text-xs text-[#1B263B]/55 dark:text-[#F4F1EA]/55">
              <span>{review.cardTitle}</span>
              <span>{t.yourChoice}{review.chosen.label}</span>
            </div>

            {review.bonusAwarded && (
              <div className="mt-4 flex items-center gap-2 rounded-xl bg-[#606C38]/12 px-4 py-2.5 text-xs font-medium text-[#606C38] dark:bg-[#606C38]/28 dark:text-[#CFE09B]">
                <Award className="h-4 w-4 shrink-0" />
                {t.bonusBanner}
              </div>
            )}

            <p className="mt-5 text-[15px] leading-relaxed text-[#1B263B] dark:text-[#F4F1EA]">
              {review.chosen.outcome}
            </p>

            {/* Unboxed attribute delta strip */}
            <div className="mt-5 flex flex-wrap items-center gap-4 border-y border-[#1B263B]/10 py-3 text-xs dark:border-[#F4F1EA]/12">
              <span className="font-mono-tab">
                {t.statPrinciple}{' '}
                <strong
                  className={
                    review.chosen.delta.principle >= 0
                      ? 'text-[#606C38] dark:text-[#B4C67E]'
                      : 'text-[#B55442] dark:text-[#E59283]'
                  }
                >
                  {formatDelta(review.chosen.delta.principle)}
                </strong>
              </span>
              <span aria-hidden="true" className="opacity-30">·</span>
              <span className="font-mono-tab">
                {t.statEmpathy}{' '}
                <strong
                  className={
                    review.chosen.delta.empathy >= 0
                      ? 'text-[#606C38] dark:text-[#B4C67E]'
                      : 'text-[#B55442] dark:text-[#E59283]'
                  }
                >
                  {formatDelta(review.chosen.delta.empathy)}
                </strong>
              </span>
              <span aria-hidden="true" className="opacity-30">·</span>
              <span className="font-mono-tab">
                {t.statWisdom}{' '}
                <strong
                  className={
                    review.chosen.delta.wisdom >= 0
                      ? 'text-[#606C38] dark:text-[#B4C67E]'
                      : 'text-[#B55442] dark:text-[#E59283]'
                  }
                >
                  {formatDelta(review.chosen.delta.wisdom)}
                </strong>
              </span>
            </div>

            <div className="mt-5 space-y-4">
              <div>
                <p className="text-xs font-semibold text-[#1B263B]/60 dark:text-[#F4F1EA]/60">
                  {t.psychReview}
                </p>
                <p className="mt-1 text-sm leading-relaxed text-[#1B263B]/80 dark:text-[#F4F1EA]/80">
                  {review.chosen.psychologyNote}
                </p>
              </div>

              <div className="rounded-xl bg-[#F4F1EA] p-4 dark:bg-[#0D1B2A]/65">
                <p className="font-display text-lg font-medium leading-relaxed text-[#1B263B] dark:text-[#F4F1EA]">
                  “{review.chosen.verse}”
                </p>
                <p className="mt-1.5 text-right text-xs text-[#D4A373]">—— {review.chosen.verseRef}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={handleNextCard}
              className="mt-6 flex min-h-[46px] w-full items-center justify-center rounded-xl bg-[#1B263B] px-5 py-2.5 text-sm font-semibold text-[#F4F1EA] transition hover:bg-[#253552] dark:bg-[#D4A373] dark:text-[#0D1B2A] dark:hover:bg-[#dfb285]"
            >
              {t.nextCard}
            </button>
          </div>
        )}
      </section>
    </div>
  );
};
