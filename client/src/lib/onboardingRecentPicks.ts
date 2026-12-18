/**
 * Recently shown First Best Move listing IDs.
 * Used to rotate onboarding picks when other qualified listings exist.
 */

const STORAGE_KEY = "f10_onboarding_recent_listing_ids_v1";
const MAX_RECENT = 24;

export function readRecentOnboardingListingIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed.map((id) => String(id)).filter(Boolean).slice(0, MAX_RECENT);
  } catch {
    return [];
  }
}

export function rememberOnboardingListingId(id: string): string[] {
  const nextId = String(id || "").trim();
  if (!nextId || typeof window === "undefined") return readRecentOnboardingListingIds();
  const next = [nextId, ...readRecentOnboardingListingIds().filter((existing) => existing !== nextId)].slice(
    0,
    MAX_RECENT
  );
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    /* ignore quota */
  }
  return next;
}

export function chooseFreshCandidate<T>(
  ranked: readonly T[],
  idOf: (item: T) => string,
  recentIds: readonly string[]
): T | null {
  if (!ranked.length) return null;
  const blocked = new Set(recentIds.map((id) => String(id)));
  const fresh = ranked.find((item) => {
    const id = idOf(item);
    return id && !blocked.has(id);
  });
  return fresh || ranked[0];
}
