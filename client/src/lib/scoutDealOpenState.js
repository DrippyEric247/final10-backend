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