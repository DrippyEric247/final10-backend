import {
  BUYER_PROTECTION_FILTER_MODES,
  defaultBuyerProtectionModeForQuery,
} from "@savvy/core/intelligence";

const STORAGE_KEY = "final10_buyer_protection_filter_v1";

export function readBuyerProtectionFilterMode(fallback = BUYER_PROTECTION_FILTER_MODES.REVIEWED_OPPORTUNITIES) {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw && Object.values(BUYER_PROTECTION_FILTER_MODES).includes(raw)) return raw;
  } catch {
    /* ignore */
  }
  return fallback;
}

export function writeBuyerProtectionFilterMode(mode) {
  try {
    if (Object.values(BUYER_PROTECTION_FILTER_MODES).includes(mode)) {
      localStorage.setItem(STORAGE_KEY, mode);
    }
  } catch {
    /* ignore */
  }
}

export function initialBuyerProtectionMode({ query = "", category = "" } = {}) {
  const stored = readBuyerProtectionFilterMode();
  if (stored) return stored;
  return defaultBuyerProtectionModeForQuery(query, category);
}