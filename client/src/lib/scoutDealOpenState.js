const STORAGE_KEY = "f10_scout_opened_packs_v1";

function readRaw() {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

export function isScoutPackOpened(listingId) {
  const id = String(listingId || "").trim();
  if (!id) return false;
  return Boolean(readRaw()[id]);
}

export function markScoutPackOpened(listingId) {
  markManyScoutPacksOpened([listingId]);
}

export function markManyScoutPacksOpened(listingIds) {
  const next = { ...readRaw() };
  (listingIds || []).forEach((lid) => {
    const id = String(lid || "").trim();
    if (id) next[id] = Date.now();
  });
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // The current results still function if storage is blocked or full.
  }
}

const UNWRAPPED_KEY = "f10_scout_unwrapped_cards_v1";
const MAX_UNWRAPPED = 500;

function readUnwrapped() {
  try {
    const raw = JSON.parse(localStorage.getItem(UNWRAPPED_KEY) || "{}");
    return raw && typeof raw === "object" ? raw : {};
  } catch {
    return {};
  }
}

export function readScoutUnwrappedIds() {
  return new Set(Object.keys(readUnwrapped()));
}

export function isScoutCardUnwrapped(listingId) {
  const id = String(listingId || "").trim();
  if (!id) return false;
  return Boolean(readUnwrapped()[id]);
}

export function markScoutCardsUnwrapped(listingIds) {
  const next = { ...readUnwrapped() };
  const now = Date.now();
  (listingIds || []).forEach((lid) => {
    const id = String(lid || "").trim();
    if (id) next[id] = now;
  });
  const entries = Object.entries(next);
  const trimmed = entries.length > MAX_UNWRAPPED
    ? Object.fromEntries(entries.sort((a, b) => b[1] - a[1]).slice(0, MAX_UNWRAPPED))
    : next;
  try {
    localStorage.setItem(UNWRAPPED_KEY, JSON.stringify(trimmed));
  } catch {
    // The current results keep their in-memory unwrapped state.
  }
}

export function readScoutViewPrefs() {
  try {
    const raw = JSON.parse(localStorage.getItem("f10_scout_view_prefs_v1") || "{}");
    return {
      viewMode: raw.viewMode === "list" ? "list" : "cards",
      skipAnimation: Boolean(raw.skipAnimation),
    };
  } catch {
    return { viewMode: "cards", skipAnimation: false };
  }
}

export function writeScoutViewPrefs(partial, prev = readScoutViewPrefs()) {
  const next = { ...prev, ...partial };
  try {
    localStorage.setItem("f10_scout_view_prefs_v1", JSON.stringify(next));
  } catch {
    // Keep the new preferences for the current view.
  }
  return next;
}