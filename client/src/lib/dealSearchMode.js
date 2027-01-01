const STORAGE_KEY = 'f10_deal_command_search_mode_v2';
export const DEAL_SEARCH_MODES = ['best_move', 'auction', 'buy_now', 'all'];
export const MANUAL_DEAL_SEARCH_MODES = ['auction', 'buy_now', 'all'];

/** Ordinary Quick Snipes / Savvy Scout hunts always start as automatic Best Move (Beta). */
export const DEFAULT_DEAL_SEARCH_MODE = 'best_move';

export function isManualSearchMode(mode) {
  return MANUAL_DEAL_SEARCH_MODES.includes(mode);
}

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

/** Skip questions is the ordinary automatic hunt, not a stored manual filter. */
export function skipQuestionsSearchMode() {
  return DEFAULT_DEAL_SEARCH_MODE;
}

/** Fresh hunts and resets always start as automatic Best Move (Beta). */
export function freshHuntSearchMode() {
  return DEFAULT_DEAL_SEARCH_MODE;
}

export function listingFormatBadge(listing) {
  if (!listing || typeof listing !== 'object') return 'Listing';
  if (listing.hasBothOptions || (listing.isAuction && listing.isBuyNow)) return 'Auction + Buy It Now';
  if (listing.isAuction) return 'Auction';
  if (listing.isBuyNow || listing.availability) return listing.availability || 'Buy It Now';
  return 'Buy It Now';
}
