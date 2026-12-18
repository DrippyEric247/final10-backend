const STORAGE_KEY = 'f10_deal_command_search_mode_v2';
export const DEAL_SEARCH_MODES = ['best_move', 'auction', 'buy_now', 'all'];

/** Default: live marketplace listings (Buy It Now). Best Move (Beta) is opt-in experimental. */
export const DEFAULT_DEAL_SEARCH_MODE = 'buy_now';

export function readPersistedSearchMode() {
  if (typeof window === 'undefined') return DEFAULT_DEAL_SEARCH_MODE;
  try {
    const v = window.localStorage.getItem(STORAGE_KEY);
    if (DEAL_SEARCH_MODES.includes(v)) return v;
  } catch {
    /* ignore */
  }
  return DEFAULT_DEAL_SEARCH_MODE;
}

export function writePersistedSearchMode(mode) {
  if (typeof window === 'undefined') return;
  if (!DEAL_SEARCH_MODES.includes(mode)) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    /* ignore */
  }
}

export function listingModeForSearchMode(mode) {
  if (mode === 'auction' || mode === 'buy_now') return mode;
  return 'mixed';
}