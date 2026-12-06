import type { JournalMoodId } from '../types';
import { BATCH_1_PROVERBS } from './scriptures/batch1';
import { BATCH_2_PSALMS_A } from './scriptures/batch2';
import { BATCH_3_PSALMS_B } from './scriptures/batch3';
import { BATCH_4_HISTORY_WISDOM } from './scriptures/batch4';
import { BATCH_5_PROPHETS } from './scriptures/batch5';
import { BATCH_6_GOSPELS_ACTS } from './scriptures/batch6';
import { BATCH_7_EPISTLES_REV } from './scriptures/batch7';

// Compact tuple: [mood, theme, ref, verse, question, modernNote]
export type RawScriptureTuple = readonly [
  JournalMoodId,
  string,
  string,
  string,
  string,
  string,
];

export interface ScriptureItem {
  id: string; // 's001' .. 's700'
  index: number; // 1 .. 700
  mood: JournalMoodId;
  theme: string;
  ref: string;
  verse: string;
  question: string;
  modernNote: string;
}

const RAW_ALL: RawScriptureTuple[] = [
  ...BATCH_1_PROVERBS,
  ...BATCH_2_PSALMS_A,
  ...BATCH_3_PSALMS_B,
  ...BATCH_4_HISTORY_WISDOM,
  ...BATCH_5_PROPHETS,
  ...BATCH_6_GOSPELS_ACTS,
  ...BATCH_7_EPISTLES_REV,
];

export const SCRIPTURE_DATABASE: ScriptureItem[] = RAW_ALL.slice(0, 700).map(
  ([mood, theme, ref, verse, question, modernNote], idx) => ({
    id: `s${String(idx + 1).padStart(3, '0')}`,
    index: idx + 1,
    mood,
    theme,
    ref,
    verse,
    question,
    modernNote,
  })
);

export const SCRIPTURE_TOTAL_COUNT = SCRIPTURE_DATABASE.length;

export function getScriptureById(id: string): ScriptureItem | undefined {
  return SCRIPTURE_DATABASE.find((item) => item.id === id);
}
