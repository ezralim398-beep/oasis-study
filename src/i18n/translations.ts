/**
 * Local static bilingual dictionary entry point (华文 / English).
 * Re-exports UI_DICT and helper formatters from ./uiDictionary with zero external API dependencies.
 */
export {
  UI_DICT as translations,
  UI_DICT,
  STORAGE_LOCALE_KEY,
  VOLUME_LABELS_EN,
  MAP_LABELS_EN,
  JOURNAL_MOOD_EN,
  TREEHOLE_MOOD_EN,
  POSTER_THEME_EN,
  WEEKDAYS_EN,
  MONTHS_EN,
  loadInitialLocale,
  getMapDisplay,
  getVolumeDisplay,
  getTreeholeMoodLabel,
  type UiLocale,
} from './uiDictionary';
