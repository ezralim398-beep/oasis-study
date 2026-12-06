import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  SCRIPTURE_DATABASE,
  SCRIPTURE_TOTAL_COUNT,
  getScriptureById,
  type ScriptureItem,
} from '../data/scriptureDatabase';
import type { JournalMoodId } from '../types';

const STORAGE_SEEN_KEY = 'seenScriptureIds';
const STORAGE_DAILY_KEY = 'oasis_stone_daily_scripture_v1';

interface DailyScriptureState {
  dateKey: string; // YYYY-MM-DD
  currentId: string;
  queue: string[]; // Fisher-Yates shuffled remaining unseen IDs
  cycle: number; // Full 700-entry cycle count
}

function getTodayKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/**
 * Unbiased Fisher-Yates (Knuth) shuffle — guarantees uniform 1/N single-draw probability
 * and strictly zero repeats across the entire 700-entry queue (nearly 2 full years!).
 */
function fisherYatesShuffle(ids: string[]): string[] {
  const arr = [...ids];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function loadSeenIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_SEEN_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const validSet = new Set(SCRIPTURE_DATABASE.map((s) => s.id));
    return parsed.filter((id): id is string => typeof id === 'string' && validSet.has(id));
  } catch {
    return [];
  }
}

function saveSeenIds(ids: string[]) {
  try {
    localStorage.setItem(STORAGE_SEEN_KEY, JSON.stringify(ids));
  } catch {
    // Ignore storage quota errors
  }
}

function buildFreshQueue(excludeIds: Set<string>, avoidFirstId?: string): string[] {
  const remaining = SCRIPTURE_DATABASE.map((s) => s.id).filter((id) => !excludeIds.has(id));
  const shuffled = fisherYatesShuffle(remaining);
  if (avoidFirstId && shuffled.length > 1 && shuffled[0] === avoidFirstId) {
    const swapIdx = 1 + Math.floor(Math.random() * (shuffled.length - 1));
    [shuffled[0], shuffled[swapIdx]] = [shuffled[swapIdx], shuffled[0]];
  }
  return shuffled;
}

function initState(): { state: DailyScriptureState; seenIds: string[] } {
  const today = getTodayKey();
  const validSet = new Set(SCRIPTURE_DATABASE.map((s) => s.id));
  let seenIds = loadSeenIds();

  try {
    const raw = localStorage.getItem(STORAGE_DAILY_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DailyScriptureState>;
      const validQueue = Array.isArray(parsed.queue)
        ? parsed.queue.filter((id): id is string => typeof id === 'string' && validSet.has(id))
        : [];
      const cycle = typeof parsed.cycle === 'number' && parsed.cycle >= 1 ? parsed.cycle : 1;

      // Same day & valid current scripture -> keep synced across reloads & tabs
      if (parsed.dateKey === today && parsed.currentId && validSet.has(parsed.currentId)) {
        if (!seenIds.includes(parsed.currentId)) {
          seenIds = [...seenIds, parsed.currentId];
          saveSeenIds(seenIds);
        }
        return {
          state: {
            dateKey: today,
            currentId: parsed.currentId,
            queue: validQueue,
            cycle,
          },
          seenIds,
        };
      }

      // New day -> automatically pop next unseen scripture from the Fisher-Yates queue
      let nextQueue = validQueue.filter((id) => !seenIds.includes(id));
      let nextCycle = cycle;
      if (nextQueue.length === 0) {
        // Exhausted all 700 scriptures! Start a brand-new shuffled 700-day cycle
        seenIds = [];
        nextQueue = buildFreshQueue(new Set(), parsed.currentId);
        nextCycle += 1;
      }
      const nextId = nextQueue.shift() || SCRIPTURE_DATABASE[0].id;
      seenIds = [...seenIds, nextId];
      saveSeenIds(seenIds);

      const nextState: DailyScriptureState = {
        dateKey: today,
        currentId: nextId,
        queue: nextQueue,
        cycle: nextCycle,
      };
      localStorage.setItem(STORAGE_DAILY_KEY, JSON.stringify(nextState));
      return { state: nextState, seenIds };
    }
  } catch {
    // Fall through to fresh initialization
  }

  // First-ever visit: shuffle all 700 IDs via Fisher-Yates
  const seenSet = new Set(seenIds);
  let queue = buildFreshQueue(seenSet);
  if (queue.length === 0) {
    seenIds = [];
    queue = buildFreshQueue(new Set());
  }
  const firstId = queue.shift() || SCRIPTURE_DATABASE[0].id;
  seenIds = [...seenIds, firstId];
  saveSeenIds(seenIds);

  const initialState: DailyScriptureState = {
    dateKey: today,
    currentId: firstId,
    queue,
    cycle: 1,
  };
  try {
    localStorage.setItem(STORAGE_DAILY_KEY, JSON.stringify(initialState));
  } catch {
    // Ignore
  }
  return { state: initialState, seenIds };
}

export interface DailyScriptureController {
  current: ScriptureItem;
  seenCount: number;
  remainingCount: number;
  totalCount: number;
  cycle: number;
  drawNext: (preferredMood?: JournalMoodId) => ScriptureItem;
}

export function useDailyScripture(): DailyScriptureController {
  const [{ state, seenIds }, setBundle] = useState(initState);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_DAILY_KEY, JSON.stringify(state));
      saveSeenIds(seenIds);
    } catch {
      // Ignore
    }
  }, [state, seenIds]);

  const current = useMemo(
    () => getScriptureById(state.currentId) || SCRIPTURE_DATABASE[0],
    [state.currentId]
  );

  /**
   * Draw the next unseen scripture without replacement (updates both Codex & Journal immediately).
   * If `preferredMood` is passed, picks the first unseen scripture matching that mood from the
   * shuffled queue so the 700-item zero-repeat guarantee stays intact.
   */
  const drawNext = useCallback(
    (preferredMood?: JournalMoodId): ScriptureItem => {
      const today = getTodayKey();
      let queue = [...state.queue];
      let nextSeen = [...seenIds];
      let nextCycle = state.cycle;

      if (queue.length === 0) {
        nextSeen = [];
        queue = buildFreshQueue(new Set(), state.currentId);
        nextCycle += 1;
      }

      let pickedIdx = 0;
      if (preferredMood) {
        const matchIdx = queue.findIndex((id) => getScriptureById(id)?.mood === preferredMood);
        if (matchIdx !== -1) {
          pickedIdx = matchIdx;
        }
      }

      const [nextId] = queue.splice(pickedIdx, 1);
      const safeId = nextId || SCRIPTURE_DATABASE[0].id;
      if (!nextSeen.includes(safeId)) {
        nextSeen.push(safeId);
      }

      setBundle({
        state: {
          dateKey: today,
          currentId: safeId,
          queue,
          cycle: nextCycle,
        },
        seenIds: nextSeen,
      });

      return getScriptureById(safeId) || SCRIPTURE_DATABASE[0];
    },
    [state, seenIds]
  );

  return {
    current,
    seenCount: seenIds.length,
    remainingCount: Math.max(0, SCRIPTURE_TOTAL_COUNT - seenIds.length),
    totalCount: SCRIPTURE_TOTAL_COUNT,
    cycle: state.cycle,
    drawNext,
  };
}
