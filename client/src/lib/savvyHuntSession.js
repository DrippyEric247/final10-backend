/**
 * Survives an unexpected Safari reload of the Savvy Hunt results screen.
 * Search, filters, listing payloads, pack progress, and scroll live here so
 * LocalDeals can restore the hunt without repeating marketplace requests
 * while the snapshot is still fresh.
 */

const SESSION_KEY = "f10_savvy_hunt_session_v1";
const BACKUP_KEY = "f10_savvy_hunt_session_backup_v1";
const EPOCH_KEY = "f10_savvy_hunt_epoch_v1";
const SESSION_ID_KEY = "f10_savvy_hunt_id_v1";
export const HUNT_SESSION_FRESH_MS = 3 * 60 * 1000;
export const HUNT_SESSION_MAX_AGE_MS = 45 * 60 * 1000;
const MAX_LISTINGS = 90;

function canUse(store) {
  try {
    const probe = "__f10_hunt_probe__";
    store.setItem(probe, "1");
    store.removeItem(probe);
    return true;
  } catch {
    return false;
  }
}

function stores() {
  if (typeof window === "undefined") return [];
  const list = [];
  try {
    if (window.sessionStorage && canUse(window.sessionStorage)) list.push(window.sessionStorage);
  } catch {
    /* private mode */
  }
  try {
    if (window.localStorage && canUse(window.localStorage)) list.push(window.localStorage);
  } catch {
    /* blocked */
  }
  return list;
}

function readFrom(store, key) {
  try {
    const parsed = JSON.parse(store.getItem(key) || "null");
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function writeTo(store, key, value) {
  try {
    store.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

function compactListing(item) {
  if (!item || typeof item !== "object") return null;
  const id = String(item.itemId ?? item.id ?? "").trim();
  if (!id) return null;
  return item;
}

function listingIds(items) {
  return (items || []).map((item) => String(item?.itemId ?? item?.id ?? "").trim()).filter(Boolean);
}

function readStoredNumber(key) {
  const [sessionStore, localStore] = stores();
  const raw = (sessionStore && sessionStore.getItem(key)) || (localStore && localStore.getItem(key)) || "0";
  const value = Number(raw);
  return Number.isFinite(value) ? value : 0;
}

function writeStored(key, value) {
  const [sessionStore, localStore] = stores();
  try {
    sessionStore?.setItem(key, String(value));
  } catch {
    /* ignore */
  }
  try {
    localStore?.setItem(key, String(value));
  } catch {
    /* ignore */
  }
}

export function readSavvyHuntEpoch() {
  return readStoredNumber(EPOCH_KEY);
}

export function readSavvyHuntSessionId() {
  const [sessionStore, localStore] = stores();
  return String((sessionStore && sessionStore.getItem(SESSION_ID_KEY)) || (localStore && localStore.getItem(SESSION_ID_KEY)) || "");
}

export function ensureSavvyHuntSessionId() {
  const existing = readSavvyHuntSessionId();
  if (existing) return existing;
  const sessionId = newHuntSessionId();
  writeStored(SESSION_ID_KEY, sessionId);
  return sessionId;
}

function newHuntSessionId() {
  if (typeof crypto !== "undefined" && crypto.randomUUID) return crypto.randomUUID();
  return `hunt-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

/** Starts a hunt that must not restore or accept writes from the previous hunt. */
export function beginNewSavvyHuntSession() {
  const epoch = readSavvyHuntEpoch() + 1;
  const sessionId = newHuntSessionId();
  writeStored(EPOCH_KEY, epoch);
  writeStored(SESSION_ID_KEY, sessionId);
  clearSavvyHuntSnapshot();
  return { epoch, sessionId };
}

function clearSavvyHuntSnapshot() {
  const [sessionStore, localStore] = stores();
  try {
    sessionStore?.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
  try {
    localStore?.removeItem(BACKUP_KEY);
  } catch {
    /* ignore */
  }
}

export function isSavvyHuntSessionFresh(session, now = Date.now()) {
  const stamp = Number(session?.fetchedAt || session?.savedAt || 0);
  if (!stamp) return false;
  return now - stamp <= HUNT_SESSION_FRESH_MS;
}

export function readSavvyHuntSession(now = Date.now()) {
  const [sessionStore, localStore] = stores();
  const fromSession = sessionStore ? readFrom(sessionStore, SESSION_KEY) : null;
  const fromBackup = localStore ? readFrom(localStore, BACKUP_KEY) : null;
  const session = fromSession || fromBackup;
  if (!session || session.huntStage !== "results") return null;
  if (Number(session.epoch || 0) !== readSavvyHuntEpoch()) return null;
  const activeId = readSavvyHuntSessionId();
  if (activeId && session.sessionId && session.sessionId !== activeId) return null;
  if (!String(session.query || "").trim()) return null;
  if (!Array.isArray(session.items) || !session.items.length) return null;
  const age = now - Number(session.savedAt || 0);
  if (!Number.isFinite(age) || age < 0 || age > HUNT_SESSION_MAX_AGE_MS) return null;
  return {
    ...session,
    items: session.items.map(compactListing).filter(Boolean).slice(0, MAX_LISTINGS),
    extraItems: (session.extraItems || []).map(compactListing).filter(Boolean).slice(0, MAX_LISTINGS),
    listingIds: Array.isArray(session.listingIds) ? session.listingIds : listingIds(session.items),
    fresh: isSavvyHuntSessionFresh(session, now),
  };
}

export function writeSavvyHuntSession(partial) {
  const query = String(partial?.query || "").trim();
  if (!query || partial?.huntStage !== "results") return null;
  const epoch = readSavvyHuntEpoch();
  if (partial.epoch != null && Number(partial.epoch) !== epoch) return null;
  const activeId = readSavvyHuntSessionId();
  const sessionId = String(partial.sessionId || "");
  if (activeId && sessionId !== activeId) return null;
  const items = (partial.items || []).map(compactListing).filter(Boolean).slice(0, MAX_LISTINGS);
  if (!items.length) return null;
  const snapshot = {
    version: 1,
    epoch,
    sessionId: sessionId || activeId,
    savedAt: Date.now(),
    fetchedAt: Number(partial.fetchedAt) || Date.now(),
    huntStage: "results",
    searchInput: String(partial.searchInput || query),
    query,
    categoryId: String(partial.categoryId || ""),
    mode: partial.mode || "best_move",
    huntIntent: partial.huntIntent || "browsing",
    huntSelections: partial.huntSelections || null,
    huntConstraints: partial.huntConstraints || null,
    openHuntId: String(partial.openHuntId || ""),
    buyerProtectionMode: partial.buyerProtectionMode || "",
    boostedActive: Boolean(partial.boostedActive),
    showPass: Boolean(partial.showPass),
    showAllSnipes: Boolean(partial.showAllSnipes),
    packSoundOn: Boolean(partial.packSoundOn),
    extraItems: (partial.extraItems || []).map(compactListing).filter(Boolean).slice(0, MAX_LISTINGS),
    pageOffset: Number(partial.pageOffset) || 0,
    hasNextPage: Boolean(partial.hasNextPage),
    items,
    listingIds: listingIds([...items, ...(partial.extraItems || [])]),
    pagination: partial.pagination || { hasNextPage: Boolean(partial.hasNextPage) },
    listingsStale: Boolean(partial.listingsStale),
    ladder: partial.ladder || null,
    scrollY: Math.max(0, Number(partial.scrollY) || 0),
    seen: partial.seen && typeof partial.seen === "object" ? partial.seen : {},
  };
  const [sessionStore, localStore] = stores();
  if (sessionStore) writeTo(sessionStore, SESSION_KEY, snapshot);
  if (localStore) writeTo(localStore, BACKUP_KEY, snapshot);
  return snapshot;
}

export function writeSavvyHuntScroll(scrollY) {
  const current = readSavvyHuntSession();
  if (!current) return;
  writeSavvyHuntSession({ ...current, scrollY });
}

export function clearSavvyHuntSession() {
  beginNewSavvyHuntSession();
}

export function listingsQueryDataFromSession(session) {
  if (!session?.items?.length) return undefined;
  return {
    normalizedItems: session.items,
    pagination: session.pagination || { hasNextPage: Boolean(session.hasNextPage) },
    stale: Boolean(session.listingsStale) || !session.fresh,
    ladder: session.ladder || null,
  };
}
