/**
 * Instant Best Move
 *
 * After a freshly-onboarded user picks 1–3 interests we fan out a small
 * number of eBay searches, score every candidate with a single composite
 * formula, and return the single highest-trust / highest-value deal to
 * render as their first personalized surface.
 *
 *   instantBestMoveScore =
 *     (trustScore   * 0.45) +
 *     (savingsPct   * 0.30) +
 *     (dealScore    * 0.15) +
 *     (urgencyScore * 0.10)
 *
 * All factors are normalized to the 0–100 range so the composite score
 * itself is 0–100 and comparable across categories.
 */

import { evaluateBestMove } from "./bestMoveEngine";
import { evaluateTrustScore } from "./trustScoreEngine";
import type { BestMoveResult } from "../types/bestMove";
import type { TrustScoreResult } from "../types/trustScore";
import { buildSellerTrustEvidence, sellerTrustEvidenceSummary } from "./sellerTrustEvidence";
import {
  desirabilityHintScore,
  getHeroSearchQueriesForInterest,
  isLowWowOnboardingTitle,
  titleMatchesHeroIntent,
} from "./categoryHeroSearchMap";
import {
  chooseFreshCandidate,
  readRecentOnboardingListingIds,
  rememberOnboardingListingId,
} from "./onboardingRecentPicks";
import { getInterestConfig, labelForInterest } from "./onboardingInterests";
import type { InterestId } from "./onboardingPreferences";
import { buildApiUrl } from "./runtimeApi";
import {
  getCategoryFallbackQueries,
  NO_PERFECT_MATCH_MESSAGE,
  normalizeBestMoveCategory,
} from "./bestMoveFallbackConfig";
import {
  normalizeBestMoveListing,
  validateBestMoveListing,
} from "./bestMoveListingValidation";
import {
  computePopularityBoost,
  computePopularityScore,
  applyDiversityRanking,
  POPULARITY_RANK_WEIGHTS,
} from "./popularityScoreEngine";

const ebayApi = (path: string) => buildApiUrl(`/ebay${path.startsWith("/") ? path : `/${path}`}`);
const DEFAULT_PER_CATEGORY_LIMIT = 20;
const MIN_ACCEPTABLE_SCORE = 50;
const HIGH_TRUST_FLOOR = 60;
const MEDIUM_TRUST_FLOOR = 55;

/** @deprecated Use getCategoryFallbackQueries(interest) — kept for legacy imports. */
export const DEFAULT_TRENDING_QUERIES = [
  "playstation 5 console",
  "car diagnostic scanner obd2",
  "office chair ergonomic",
  "airpods pro",
  "air jordan sneakers",
] as const;

function mapInterestToBestMoveCategory(interest: InterestId): string {
  if (interest === "tech") return "electronics";
  if (interest === "sneakers") return "fashion";
  return normalizeBestMoveCategory(interest) || interest;
}

export const WIDENED_SEARCH_MESSAGE =
  "Savvy Scout widened the search to find a safer Best Move.";

type SearchFilters = {
  listingMode?: string;
};

type EbayListingsFetchResult = {
  items: RawListing[];
  ok: boolean;
  status: number;
  error?: string;
};

export type RawListing = Record<string, unknown> & {
  id?: string | number;
  itemId?: string | number;
  title?: string;
  imageUrl?: string;
  image?: string;
  itemWebUrl?: string;
  url?: string;
  price?: number | string;
  currentBid?: number | string;
  currentBidPrice?: number | string;
  buyNowPrice?: number | string;
  marketValue?: number | string;
  bidCount?: number | string;
  timeRemaining?: number | string;
  secondsRemaining?: number | string;
  condition?: string;
  shippingCost?: number | string;
  currency?: string;
  isAuction?: boolean;
  isBuyNow?: boolean;
  seller?: string;
  sellerFeedbackPercent?: number | string;
  sellerFeedbackCount?: number | string;
  sellerTopRated?: boolean | string;
  sellerAccountAgeDays?: number | string;
};

export type InstantBestMoveCandidate = {
  listing: RawListing;
  interest: InterestId;
  trust: TrustScoreResult;
  decision: BestMoveResult;
  savingsPercent: number;
  savingsAmount: number;
  urgencyScore: number;
  instantScore: number;
  popularityScore?: number;
  popularityBoost?: number;
};

export type InstantBestMoveResult = {
  pick: InstantBestMoveCandidate | null;
  alternates: InstantBestMoveCandidate[];
  matchType:
    | "exact"
    | "next_best_win"
    | "closest_strong_match"
    | "global_next_best_win"
    | "cached_fallback"
    | "watching";
  /** True when a broader query/category retry produced the pick. */
  widenedSearch?: boolean;
  matchLabel:
    | "Exact Match"
    | "Next Best Win"
    | "Closest Strong Match"
    | "Global Next Best Win"
    | "Savvy Pick"
    | "Savvy Watching";
  matchMessage: string;
  pickedReason: string;
  /** Interests the engine was actually able to search. */
  searchedInterests: InterestId[];
  /** Interests that returned zero listings. */
  emptyInterests: InterestId[];
  totalCandidates: number;
};

function toNum(value: unknown): number | null {
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function pickComparablePrice(item: RawListing): number | null {
  return (
    toNum(item.buyNowPrice) ??
    toNum(item.currentBidPrice ?? item.currentBid) ??
    toNum(item.price)
  );
}

function pickSecondsRemaining(item: RawListing): number | null {
  return toNum(item.secondsRemaining) ?? toNum(item.timeRemaining);
}

function urgencyFromSeconds(secondsRemaining: number | null): number {
  if (secondsRemaining == null || secondsRemaining <= 0) return 35;
  if (secondsRemaining <= 10 * 60) return 100;
  if (secondsRemaining <= 30 * 60) return 92;
  if (secondsRemaining <= 60 * 60) return 82;
  if (secondsRemaining <= 6 * 60 * 60) return 65;
  if (secondsRemaining <= 24 * 60 * 60) return 50;
  if (secondsRemaining <= 3 * 24 * 60 * 60) return 38;
  return 25;
}

function computeSavings(
  item: RawListing,
  decision: BestMoveResult
): { savingsAmount: number; savingsPercent: number } {
  const price = pickComparablePrice(item);
  const market = toNum(item.marketValue);
  if (!price || !market || market <= 0) {
    return {
      savingsAmount: Math.max(0, Number(decision.estimatedSavings) || 0),
      savingsPercent: 0,
    };
  }
  const savings = Math.max(0, market - price);
  const pct = clamp((savings / market) * 100, 0, 90);
  return {
    savingsAmount: Math.round(savings * 100) / 100,
    savingsPercent: Math.round(pct * 10) / 10,
  };
}

function composeInstantScore(
  trustScore: number,
  savingsPercent: number,
  dealScore: number,
  urgencyScore: number,
  popularityBoost = 0
): number {
  // Savings can reasonably saturate around ~60% under market; clamp to 100
  // so mega-low-trust gigantic "too good to be true" listings cannot runaway
  // score purely on savings.
  const normalizedSavings = clamp(savingsPercent * 1.5, 0, 100);
  const composite =
    trustScore * 0.58 +
    normalizedSavings * 0.18 +
    dealScore * 0.14 +
    urgencyScore * 0.1 +
    popularityBoost;
  return Math.round(composite * 10) / 10;
}

function listingIdentity(item: RawListing): string {
  const raw = item.itemId ?? item.id;
  if (raw != null) return String(raw);
  return String(item.itemWebUrl ?? item.url ?? item.title ?? Math.random());
}

function normalizeListing(item: RawListing): RawListing {
  const normalized = normalizeBestMoveListing(item);
  if (!normalized) return item;
  return normalized as RawListing;
}

function isRenderableListing(item: RawListing): boolean {
  return validateBestMoveListing(item, {
    requireTrust: false,
    log: true,
    source: "instant_best_move",
  }).valid;
}

function isValidEbayCategoryId(categoryId?: string): boolean {
  const cat = String(categoryId || "").trim();
  return /^\d+$/.test(cat);
}

function authHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  try {
    const token =
      typeof window !== "undefined"
        ? window.localStorage.getItem("f10_token")
        : null;
    if (token) headers.Authorization = `Bearer ${token}`;
  } catch {
    /* ignore */
  }
  return headers;
}

function sellerFeedbackCount(listing: RawListing): number {
  return toNum(listing.sellerFeedbackCount) ?? 0;
}

function isUnderMarket(c: InstantBestMoveCandidate): boolean {
  if (c.savingsAmount > 0) return true;
  const market = toNum(c.listing.marketValue);
  const price = pickComparablePrice(c.listing);
  return Boolean(market && price && market > price);
}

function isLowCompetition(listing: RawListing): boolean {
  const bids = toNum(listing.bidCount);
  if (bids == null) return true;
  return bids <= 12;
}

type QualityTier = "strict" | "standard" | "relaxed";

function meetsBestMoveQuality(
  c: InstantBestMoveCandidate,
  tier: QualityTier
): boolean {
  if (!isRenderableListing(c.listing)) return false;
  if (c.decision.bestMove === "pass") return false;
  if (!c.trust.safeToRecommend) return false;

  const trust = c.trust.trustScore;
  const level = c.trust.trustLevel;
  const feedback = sellerFeedbackCount(c.listing);
  const sellerOk =
    feedback > 0 ||
    Boolean(c.trust.isEstablishedSeller) ||
    Boolean(c.trust.isMegaReputation);
  const bandOk = level === "high" || level === "medium";

  if (tier === "strict") {
    return isAcceptableFirstImpression(c);
  }

  if (tier === "standard") {
    return (
      trust >= HIGH_TRUST_FLOOR &&
      bandOk &&
      sellerOk &&
      isUnderMarket(c) &&
      isLowCompetition(c.listing) &&
      c.instantScore >= MIN_ACCEPTABLE_SCORE
    );
  }

  return trust >= MEDIUM_TRUST_FLOOR && bandOk && sellerOk;
}

async function fetchEbaySearchListings(opts: {
  q: string;
  categoryId?: string;
  limit?: number;
  signal?: AbortSignal;
  engine: string;
  interest?: InterestId;
  filters?: SearchFilters;
}): Promise<EbayListingsFetchResult> {
  const limit = opts.limit ?? DEFAULT_PER_CATEGORY_LIMIT;
  const query = String(opts.q || "").trim() || "electronics";
  const catRaw = String(opts.categoryId || "").trim();
  const params = new URLSearchParams({ q: query, limit: String(limit) });
  if (isValidEbayCategoryId(catRaw)) {
    params.set("categoryId", catRaw);
  }
  if (opts.filters?.listingMode) {
    params.set("listingMode", opts.filters.listingMode);
  }

  const url = `${ebayApi("/search")}?${params.toString()}`;
  debugLog("api_request", {
    engine: opts.engine,
    interest: opts.interest,
    query,
    categoryId: isValidEbayCategoryId(catRaw) ? catRaw : "",
    categoryIdSkipped: catRaw && !isValidEbayCategoryId(catRaw) ? catRaw : undefined,
    filters: opts.filters ?? {},
    url,
  });

  try {
    const res = await fetch(url, { headers: authHeaders(), signal: opts.signal });
    let payload: Record<string, unknown> | null = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    const items = Array.isArray(payload?.items)
      ? (payload.items as RawListing[]).map(normalizeListing)
      : [];
    debugLog("api_response", {
      engine: opts.engine,
      interest: opts.interest,
      query,
      categoryId: isValidEbayCategoryId(catRaw) ? catRaw : "",
      status: res.status,
      ok: res.ok,
      resultCount: items.length,
      error: res.ok
        ? undefined
        : String(payload?.error || payload?.message || res.statusText),
    });
    if (!res.ok) {
      return {
        items: [],
        ok: false,
        status: res.status,
        error: String(payload?.error || payload?.message || res.statusText),
      };
    }
    return { items, ok: true, status: res.status };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    debugLog("api_response", {
      engine: opts.engine,
      interest: opts.interest,
      query,
      categoryId: isValidEbayCategoryId(catRaw) ? catRaw : "",
      status: 0,
      ok: false,
      resultCount: 0,
      error: message,
    });
    return { items: [], ok: false, status: 0, error: message };
  }
}

/** User query + category, then same query with all categories (no categoryId). */
async function searchWithCategoryFallback(opts: {
  q: string;
  categoryId?: string;
  limit?: number;
  signal?: AbortSignal;
  engine: string;
  interest?: InterestId;
}): Promise<{ items: RawListing[]; widened: boolean }> {
  const cat = String(opts.categoryId || "").trim();
  if (cat && isValidEbayCategoryId(cat)) {
    const narrow = await fetchEbaySearchListings({ ...opts, categoryId: cat });
    if (narrow.items.length) {
      return { items: narrow.items, widened: false };
    }
    debugLog("category_retry", {
      query: opts.q,
      droppedCategoryId: cat,
      reason: "empty_or_failed",
    });
    const broad = await fetchEbaySearchListings({ ...opts, categoryId: undefined });
    return { items: broad.items, widened: true };
  }

  if (cat && !isValidEbayCategoryId(cat)) {
    debugLog("category_retry", {
      query: opts.q,
      droppedCategoryId: cat,
      reason: "invalid_non_numeric",
    });
  }
  const res = await fetchEbaySearchListings({ ...opts, categoryId: undefined });
  return { items: res.items, widened: Boolean(cat) };
}

async function searchInterest(
  interest: InterestId,
  signal?: AbortSignal,
  limit: number = DEFAULT_PER_CATEGORY_LIMIT,
  categoryId?: string
): Promise<{ items: RawListing[]; widened: boolean }> {
  const cfg = getInterestConfig(interest);
  if (!cfg) return { items: [], widened: false };
  return searchWithCategoryFallback({
    q: cfg.query,
    categoryId,
    limit,
    signal,
    engine: "interest_search",
    interest,
  });
}

async function searchQuickSnipesGlobal(
  interestHint: InterestId,
  signal?: AbortSignal,
  limit: number = DEFAULT_PER_CATEGORY_LIMIT
): Promise<RawListing[]> {
  const cfg = getInterestConfig(interestHint);
  const q = cfg?.query || "electronics";
  const params = new URLSearchParams({ q, limit: String(limit) });
  debugLog("api_request", { engine: "quick_snipes_global", query: q, limit });
  try {
    const res = await fetch(`${ebayApi("/final10")}?${params.toString()}`, {
      headers: authHeaders(),
      signal,
    });
    let payload: Record<string, unknown> | null = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    const raw = Array.isArray(payload?.items) ? (payload.items as RawListing[]) : [];
    debugLog("api_response", {
      engine: "quick_snipes_global",
      query: q,
      status: res.status,
      ok: res.ok,
      resultCount: raw.length,
    });
    if (!res.ok) return [];
    return raw.map(normalizeListing);
  } catch (err) {
    debugLog("api_response", {
      engine: "quick_snipes_global",
      query: q,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}

async function searchTrendingGlobal(
  interestHint: InterestId,
  signal?: AbortSignal,
  limit: number = DEFAULT_PER_CATEGORY_LIMIT
): Promise<RawListing[]> {
  const category = TRENDING_CATEGORY_BY_INTEREST[interestHint] || "all";
  const params = new URLSearchParams({ category, limit: String(limit) });
  debugLog("api_request", { engine: "trending_global", category, limit });
  try {
    const res = await fetch(`${ebayApi("/trending")}?${params.toString()}`, {
      headers: authHeaders(),
      signal,
    });
    let payload: Record<string, unknown> | null = null;
    try {
      payload = await res.json();
    } catch {
      payload = null;
    }
    const raw = Array.isArray(payload?.items) ? (payload.items as RawListing[]) : [];
    debugLog("api_response", {
      engine: "trending_global",
      category,
      status: res.status,
      ok: res.ok,
      resultCount: raw.length,
    });
    if (!res.ok) return [];
    return raw.map(normalizeListing);
  } catch (err) {
    debugLog("api_response", {
      engine: "trending_global",
      category,
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}

async function searchCategoryFallbackQueries(
  interest: InterestId,
  signal?: AbortSignal,
  limit: number = DEFAULT_PER_CATEGORY_LIMIT
): Promise<RawListing[]> {
  const category = mapInterestToBestMoveCategory(interest);
  const queries = getCategoryFallbackQueries(category);
  const seen = new Set<string>();
  const merged: RawListing[] = [];
  for (const q of queries) {
    const { items } = await searchWithCategoryFallback({
      q,
      signal,
      limit: Math.max(8, Math.floor(limit / 2)),
      engine: "category_fallback_query",
      interest,
    });
    for (const item of items) {
      const id = listingIdentity(item);
      if (seen.has(id)) continue;
      seen.add(id);
      merged.push(item);
    }
  }
  debugLog("category_fallback_queries_merged", { interest, category, resultCount: merged.length });
  return merged;
}

function buildMockSafeDeal(interest: InterestId): InstantBestMoveCandidate | null {
  const category = mapInterestToBestMoveCategory(interest);
  const queries = getCategoryFallbackQueries(category);
  const titleHint = queries[0] || "electronics deal";
  const listing = normalizeListing({
    id: `f10-mock-safe-best-move-${interest}`,
    itemId: `f10-mock-safe-best-move-${interest}`,
    title: `${titleHint} — Savvy starter Best Move`,
    imageUrl:
      "https://i.ebayimg.com/images/g/placeholder/v1|0|0.jpg",
    itemWebUrl: `https://www.ebay.com/itm/f10-mock-safe-best-move-${interest}`,
    buyNowPrice: 449.99,
    marketValue: 519.99,
    currency: "USD",
    isBuyNow: true,
    seller: "verified_marketplace_seller",
    sellerFeedbackPercent: 99.4,
    sellerFeedbackCount: 2840,
    sellerTopRated: true,
    bidCount: 3,
    condition: "Used",
    shippingCost: 0,
  });
  if (!isRenderableListing(listing)) return null;
  return scoreListing(listing, interest);
}

export function scoreListing(
  listing: RawListing,
  interest: InterestId
): InstantBestMoveCandidate {
  const trust = evaluateTrustScore({
    title: listing.title,
    imageUrl: listing.imageUrl,
    marketValue: listing.marketValue,
    price: listing.price,
    currentBidPrice: listing.currentBidPrice ?? listing.currentBid,
    buyNowPrice: listing.buyNowPrice,
    shippingCost: listing.shippingCost,
    condition: listing.condition,
    seller: listing.seller,
    sellerFeedbackPercent: listing.sellerFeedbackPercent,
    sellerFeedbackCount: listing.sellerFeedbackCount,
    sellerTopRated: listing.sellerTopRated,
    sellerAccountAgeDays: listing.sellerAccountAgeDays,
  });

  const decision = evaluateBestMove({
    currentBid: listing.currentBidPrice ?? listing.currentBid,
    buyNowPrice: listing.buyNowPrice,
    marketValue: listing.marketValue,
    marketConfidence: (listing as any).marketConfidence,
    trustScore: trust.trustScore,
    bidCount: listing.bidCount,
    secondsRemaining: pickSecondsRemaining(listing),
    condition: listing.condition,
    shippingCost: listing.shippingCost,
    isAuction: listing.isAuction,
    isBuyNow: listing.isBuyNow,
  });

  const { savingsAmount, savingsPercent } = computeSavings(listing, decision);
  const urgencyScore = urgencyFromSeconds(pickSecondsRemaining(listing));
  const popularity = computePopularityScore(listing, interest);
  const popularityBoost = computePopularityBoost(popularity.score, {
    dealScore: decision.dealScore,
    savingsPct: savingsPercent,
  });

  const instantScore = composeInstantScore(
    trust.trustScore,
    savingsPercent,
    decision.dealScore,
    urgencyScore,
    popularityBoost
  );

  return {
    listing,
    interest,
    trust,
    decision,
    savingsPercent,
    savingsAmount,
    urgencyScore,
    instantScore,
    popularityScore: popularity.score,
    popularityBoost,
  };
}

export function rankCandidates(
  candidates: InstantBestMoveCandidate[]
): InstantBestMoveCandidate[] {
  const sorted = [...candidates].sort((a, b) => {
    // Gate: exclude 'pass' recommendations from the top slot whenever a
    // non-pass candidate exists.
    const aPass = a.decision.bestMove === "pass" ? 1 : 0;
    const bPass = b.decision.bestMove === "pass" ? 1 : 0;
    if (aPass !== bPass) return aPass - bPass;
    if (b.instantScore !== a.instantScore) return b.instantScore - a.instantScore;
    // Tie-breakers: higher trust, then cheaper comparable price.
    if (b.trust.trustScore !== a.trust.trustScore) {
      return b.trust.trustScore - a.trust.trustScore;
    }
    const ap = pickComparablePrice(a.listing) ?? Infinity;
    const bp = pickComparablePrice(b.listing) ?? Infinity;
    return ap - bp;
  });

  return applyDiversityRanking(
    sorted.map((c) => ({ ...c, rankScore: c.instantScore, category: c.interest })),
    { scoreKey: "rankScore", categoryKey: "category", limit: POPULARITY_RANK_WEIGHTS.diversityWindow }
  );
}

function isAcceptableFirstImpression(c: InstantBestMoveCandidate): boolean {
  if (!isRenderableListing(c.listing)) return false;
  if (!c.trust.safeToRecommend) return false;
  if (c.trust.trustScore < HIGH_TRUST_FLOOR) return false;
  if (c.decision.bestMove === "pass") return false;
  return c.instantScore >= MIN_ACCEPTABLE_SCORE;
}

function pickBestCandidate(
  ranked: InstantBestMoveCandidate[],
  tiers: QualityTier[] = ["strict", "standard", "relaxed"]
): InstantBestMoveCandidate | null {
  for (const tier of tiers) {
    const hit = ranked.find((c) => meetsBestMoveQuality(c, tier));
    if (hit) return hit;
  }
  return null;
}

function isLowWowOnboardingCandidate(c: InstantBestMoveCandidate): boolean {
  return isLowWowOnboardingTitle(String(c.listing.title || ""));
}

function filterOnboardingHeroCandidates(
  candidates: InstantBestMoveCandidate[],
  interest: InterestId,
  requireHeroIntent: boolean
): InstantBestMoveCandidate[] {
  return candidates.filter((c) => {
    if (isLowWowOnboardingCandidate(c)) return false;
    if (requireHeroIntent && !titleMatchesHeroIntent(interest, String(c.listing.title || ""))) {
      return false;
    }
    return true;
  });
}

/** Composite score for comparing one finalist per selected category. */
export function computeOnboardingFinalistScore(c: InstantBestMoveCandidate): number {
  const trust = c.trust.trustScore;
  const savings = hasVerifiedMarketEvidence(c) ? clamp(c.savingsPercent * 1.55, 0, 100) : 0;
  const seller = c.trust.isMegaReputation
    ? 96
    : c.trust.isEstablishedSeller
      ? 84
      : c.trust.trustLevel === "high"
        ? 76
        : 58;
  const bids = toNum(c.listing.bidCount) ?? 0;
  const demand = clamp(bids * 7 + Math.min(bids, 8) * 4, 0, 100);
  const heroBoost = titleMatchesHeroIntent(c.interest, String(c.listing.title || ""))
    ? 14
    : 0;
  const underMarketBoost = hasVerifiedMarketEvidence(c) ? 10 : 0;
  const popularityBoost =
    (c.popularityScore ?? computePopularityScore(c.listing, c.interest).score) *
    POPULARITY_RANK_WEIGHTS.finalistBoost;
  return (
    trust * 0.34 +
    savings * 0.26 +
    seller * 0.16 +
    demand * 0.08 +
    heroBoost +
    underMarketBoost +
    desirabilityHintScore(String(c.listing.title || "")) +
    c.instantScore * 0.06 +
    popularityBoost
  );
}

function compareOnboardingFinalists(
  a: InstantBestMoveCandidate,
  b: InstantBestMoveCandidate
): number {
  return computeOnboardingFinalistScore(a) - computeOnboardingFinalistScore(b);
}

function hasVerifiedMarketEvidence(c: InstantBestMoveCandidate): boolean {
  const market = toNum(c.listing.marketValue);
  const price = pickComparablePrice(c.listing);
  return Boolean(market && price && market > price && c.savingsAmount > 0);
}

function buildHeroPickedReason(pick: InstantBestMoveCandidate): string {
  const label = labelForInterest(pick.interest);
  if (hasVerifiedMarketEvidence(pick)) {
    return `Personalized ${label} discovery with verified sold-price evidence showing it under that range.`;
  }
  if (pick.trust.trustScore >= 78) {
    return `Personalized ${label} discovery. Seller trust is strong. Market valuation evidence is not sufficient to claim savings.`;
  }
  return `Personalized ${label} discovery from live listings in your interests. Not a verified savings claim.`;
}

function buildHeroMatchMessage(
  pick: InstantBestMoveCandidate,
  finalistCount: number
): string {
  const savingsLine = hasVerifiedMarketEvidence(pick)
    ? `Verified range shows about ${pick.savingsPercent >= 1 ? `${Math.round(pick.savingsPercent)}%` : formatUsd(pick.savingsAmount)} under that midpoint.`
    : "Personalized discovery. Not a verified savings claim.";
  const evidence = buildSellerTrustEvidence(
    (pick.listing || {}) as Record<string, unknown>,
    pick.trust
  );
  const sellerLine =
    evidence.positiveFeedbackPercent != null
      ? `Seller: ${sellerTrustEvidenceSummary(evidence)}. ${evidence.final10Note}`
      : evidence.final10Note;
  return [
    `Compared ${finalistCount} category ${finalistCount === 1 ? 'winner' : 'winners'} from your picks.`,
    sellerLine,
    savingsLine,
    'Savvy Points unlock when you act on this move.',
  ].join(' ');
}

function formatUsd(amount: number): string {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: "USD",
    maximumFractionDigits: amount >= 100 ? 0 : 2,
  }).format(amount);
}

async function searchCategoryHeroFinalist(
  interest: InterestId,
  options: FetchInstantBestMoveOptions
): Promise<{
  finalist: InstantBestMoveCandidate | null;
  pool: InstantBestMoveCandidate[];
  widened: boolean;
  scoredCount: number;
}> {
  const cfg = getInterestConfig(interest);
  const heroQueries = [...getHeroSearchQueriesForInterest(interest)];
  const fallbackQuery = cfg?.query && !heroQueries.includes(cfg.query) ? [cfg.query] : [];
  const queries = [...heroQueries, ...fallbackQuery];
  const rotateBy = readRecentOnboardingListingIds().length % Math.max(queries.length, 1);
  const rotated = queries.slice(rotateBy).concat(queries.slice(0, rotateBy));
  const pool: InstantBestMoveCandidate[] = [];
  const seen = new Set<string>();
  let widened = false;

  for (let i = 0; i < rotated.length; i += 1) {
    const q = rotated[i];
    const isHeroQuery = heroQueries.includes(q);
    const { items, widened: wasWidened } = await searchWithCategoryFallback({
      q,
      limit: options.perCategoryLimit ?? DEFAULT_PER_CATEGORY_LIMIT,
      signal: options.signal,
      engine: isHeroQuery ? "onboarding_hero_search" : "onboarding_category_fallback",
      interest,
    });
    widened = widened || wasWidened;
    const scored = filterOnboardingHeroCandidates(
      items.map((raw) => scoreListing(raw, interest)),
      interest,
      isHeroQuery
    );
    for (const candidate of scored) {
      const id = listingIdentity(candidate.listing);
      if (seen.has(id)) continue;
      seen.add(id);
      pool.push(candidate);
    }
  }

  const ranked = [...pool].sort((a, b) => computeOnboardingFinalistScore(b) - computeOnboardingFinalistScore(a));
  const fresh = chooseFreshCandidate(ranked, (c) => listingIdentity(c.listing), readRecentOnboardingListingIds());
  const qualified = fresh && meetsBestMoveQuality(fresh, "relaxed") ? fresh : ranked.find((c) => meetsBestMoveQuality(c, "relaxed")) || null;

  return { finalist: qualified, pool: ranked, widened, scoredCount: pool.length };
}

async function fetchFirstOnboardingHeroBestMove(
  interests: ReadonlyArray<InterestId>,
  options: FetchInstantBestMoveOptions
): Promise<InstantBestMoveResult | null> {
  const unique = Array.from(new Set(interests));
  if (!unique.length) return null;

  debugLog("hero_search_start", { interests: unique });

  const settled = await Promise.allSettled(
    unique.map((interest) => searchCategoryHeroFinalist(interest, options))
  );

  const finalists: InstantBestMoveCandidate[] = [];
  const emptyInterests: InterestId[] = [];
  let widened = false;
  let totalScored = 0;
  const combined: InstantBestMoveCandidate[] = [];
  const seen = new Set<string>();

  settled.forEach((entry, idx) => {
    const interest = unique[idx];
    if (entry.status !== "fulfilled") {
      emptyInterests.push(interest);
      return;
    }
    const { finalist, pool, widened: wasWidened, scoredCount } = entry.value;
    widened = widened || wasWidened;
    totalScored += scoredCount;
    if (finalist) finalists.push(finalist);
    else emptyInterests.push(interest);
    for (const candidate of pool || []) {
      const id = listingIdentity(candidate.listing);
      if (seen.has(id)) continue;
      seen.add(id);
      combined.push(candidate);
    }
  });

  const rankedCombined = [...combined].sort(
    (a, b) => computeOnboardingFinalistScore(b) - computeOnboardingFinalistScore(a)
  );
  const recent = readRecentOnboardingListingIds();
  const pick =
    chooseFreshCandidate(rankedCombined, (c) => listingIdentity(c.listing), recent) ||
    (finalists.length
      ? finalists.reduce((best, c) => (compareOnboardingFinalists(c, best) > 0 ? c : best))
      : null);

  if (!pick) {
    debugLog("hero_search_empty", { interests: unique, totalScored });
    return null;
  }

  rememberOnboardingListingId(listingIdentity(pick.listing));

  debugLog("hero_search_pick", {
    pickInterest: pick.interest,
    finalistCount: finalists.length,
    trustScore: pick.trust.trustScore,
    savingsPercent: pick.savingsPercent,
    title: pick.listing.title,
  });

  const heroResult = buildSuccessResult(pick, rankedCombined.length ? rankedCombined : [pick], {
    matchType: hasVerifiedMarketEvidence(pick) ? "exact" : "closest_strong_match",
    matchLabel: hasVerifiedMarketEvidence(pick) ? "Exact Match" : "Closest Strong Match",
    matchMessage: buildHeroMatchMessage(pick, Math.max(finalists.length, rankedCombined.length)),
    pickedReason: buildHeroPickedReason(pick),
    searchedInterests: unique,
    emptyInterests,
    totalCandidates: Math.max(rankedCombined.length, totalScored),
    widenedSearch: widened,
  });
  return heroResult;
}

type InterestSearchResult = {
  searchedInterests: InterestId[];
  emptyInterests: InterestId[];
  candidates: InstantBestMoveCandidate[];
  widened: boolean;
};

const RELATED_FALLBACK_MAP: Record<InterestId, InterestId[]> = {
  gaming: ["tech", "collectibles"],
  tech: ["gaming", "home"],
  sneakers: ["fashion", "collectibles"],
  fashion: ["sneakers"],
  collectibles: ["gaming", "gaming", "sneakers"],
  home: ["tech"],
  auto: ["tech", "collectibles"],
};

const TRENDING_CATEGORY_BY_INTEREST: Record<InterestId, string> = {
  gaming: "electronics",
  tech: "electronics",
  sneakers: "fashion",
  fashion: "fashion",
  collectibles: "collectibles",
  home: "home",
  auto: "automotive",
};

function debugLog(stage: string, detail: Record<string, unknown>): void {
  // eslint-disable-next-line no-console
  console.info(`[OnboardingBestMove] ${stage}`, detail);
}

async function searchInterestSet(
  interests: InterestId[],
  options: FetchInstantBestMoveOptions,
  categoryId?: string
): Promise<InterestSearchResult> {
  const { signal, perCategoryLimit } = options;
  const settled = await Promise.allSettled(
    interests.map((interest) =>
      searchInterest(interest, signal, perCategoryLimit, categoryId).then((result) => ({
        interest,
        ...result,
      }))
    )
  );

  const searchedInterests: InterestId[] = [];
  const emptyInterests: InterestId[] = [];
  const candidates: InstantBestMoveCandidate[] = [];
  const seen = new Set<string>();
  let widened = false;

  settled.forEach((entry, idx) => {
    const interest = interests[idx];
    if (entry.status !== "fulfilled") return;
    searchedInterests.push(interest);
    const { items, widened: wasWidened } = entry.value;
    if (wasWidened) widened = true;
    if (!items.length) {
      emptyInterests.push(interest);
      return;
    }
    for (const raw of items) {
      const listing = normalizeListing(raw);
      if (!isRenderableListing(listing)) continue;
      const id = listingIdentity(listing);
      if (seen.has(id)) continue;
      seen.add(id);
      candidates.push(scoreListing(listing, interest));
    }
  });

  return { searchedInterests, emptyInterests, candidates, widened };
}

function mergeCandidates(
  target: InstantBestMoveCandidate[],
  seen: Set<string>,
  items: RawListing[],
  interest: InterestId
) {
  for (const raw of items) {
    const listing = normalizeListing(raw);
    if (!isRenderableListing(listing)) continue;
    const id = listingIdentity(listing);
    if (seen.has(id)) continue;
    seen.add(id);
    target.push(scoreListing(listing, interest));
  }
}

function buildSuccessResult(
  pick: InstantBestMoveCandidate,
  ranked: InstantBestMoveCandidate[],
  base: {
    matchType: InstantBestMoveResult["matchType"];
    matchLabel: InstantBestMoveResult["matchLabel"];
    matchMessage: string;
    pickedReason: string;
    searchedInterests: InterestId[];
    emptyInterests: InterestId[];
    totalCandidates: number;
    widenedSearch?: boolean;
  }
): InstantBestMoveResult {
  const alternates = ranked
    .filter((c) => c !== pick && meetsBestMoveQuality(c, "standard"))
    .slice(0, 4);
  // First onboarding hero path returns only the single strongest pick (no alternates).
  return {
    pick,
    alternates,
    matchType: base.matchType,
    matchLabel: base.matchLabel,
    matchMessage: base.matchMessage,
    pickedReason: base.pickedReason,
    searchedInterests: base.searchedInterests,
    emptyInterests: base.emptyInterests,
    totalCandidates: base.totalCandidates,
    widenedSearch: Boolean(base.widenedSearch),
  };
}

export type FetchInstantBestMoveOptions = {
  signal?: AbortSignal;
  /** Per-category listing cap. */
  perCategoryLimit?: number;
};

export async function fetchInstantBestMove(
  interests: ReadonlyArray<InterestId>,
  options: FetchInstantBestMoveOptions = {}
): Promise<InstantBestMoveResult> {
  const unique = Array.from(new Set(interests));
  const primary = unique[0] ?? "gaming";
  debugLog("best_move_run", { selectedInterests: unique, options });

  if (unique.length === 0) {
    const mock = buildMockSafeDeal("gaming");
    if (mock) {
      return buildSuccessResult(mock, [mock], {
        matchType: "cached_fallback",
        matchLabel: "Savvy Pick",
        matchMessage: WIDENED_SEARCH_MESSAGE,
        pickedReason: "Showing a safe starter pick while you choose interests.",
        searchedInterests: [],
        emptyInterests: [],
        totalCandidates: 1,
        widenedSearch: true,
      });
    }
    return {
      pick: null,
      alternates: [],
      matchType: "watching",
      matchLabel: "Savvy Watching",
      matchMessage: NO_PERFECT_MATCH_MESSAGE,
      pickedReason: "Choose interests to personalize your Best Move.",
      searchedInterests: [],
      emptyInterests: [],
      totalCandidates: 0,
      widenedSearch: false,
    };
  }

  try {
    // 0) First onboarding — one hero search per selected category, compare finalists
    const heroResult = await fetchFirstOnboardingHeroBestMove(unique, options);
    if (heroResult?.pick) {
      debugLog("fallback_step_used", { step: 0, label: "category_hero_search" });
      return heroResult;
    }

    let widened = false;
    let searchedInterests: InterestId[] = [];
    let emptyInterests: InterestId[] = [];
    const allCandidates: InstantBestMoveCandidate[] = [];
    const seen = new Set<string>();

    // 1) User interests (query + optional category retry → all categories)
    const exactSearch = await searchInterestSet(unique, options);
    widened = widened || exactSearch.widened;
    searchedInterests = [...searchedInterests, ...exactSearch.searchedInterests];
    emptyInterests = [...emptyInterests, ...exactSearch.emptyInterests];
    for (const c of exactSearch.candidates) {
      const id = listingIdentity(c.listing);
      if (seen.has(id)) continue;
      seen.add(id);
      allCandidates.push(c);
    }

    let ranked = rankCandidates(allCandidates);
    let pick = pickBestCandidate(ranked);
    if (pick) {
      debugLog("fallback_step_used", { step: 1, label: "interest_query", totalResults: allCandidates.length });
      return buildSuccessResult(pick, ranked, {
        matchType: "exact",
        matchLabel: "Exact Match",
        matchMessage: "Great match in your selected category.",
        pickedReason: `Best trust + savings pick in ${labelForInterest(pick.interest)}.`,
        searchedInterests,
        emptyInterests,
        totalCandidates: allCandidates.length,
        widenedSearch: widened,
      });
    }

    // 2) Same interest queries — explicitly all categories (no categoryId)
    const broadSearch = await searchInterestSet(unique, options, "");
    widened = true;
    searchedInterests = Array.from(new Set([...searchedInterests, ...broadSearch.searchedInterests]));
    emptyInterests = [...emptyInterests, ...broadSearch.emptyInterests];
    const beforeBroad = allCandidates.length;
    for (const c of broadSearch.candidates) {
      const id = listingIdentity(c.listing);
      if (seen.has(id)) continue;
      seen.add(id);
      allCandidates.push(c);
    }
    ranked = rankCandidates(allCandidates);
    pick = pickBestCandidate(ranked);
    if (pick) {
      debugLog("fallback_step_used", {
        step: 2,
        label: "interest_all_categories",
        newResults: allCandidates.length - beforeBroad,
      });
      return buildSuccessResult(pick, ranked, {
        matchType: "closest_strong_match",
        matchLabel: "Closest Strong Match",
        matchMessage: `Expanded beyond ${interestLabelList(unique)} to find a safer live deal.`,
        pickedReason: `Strongest trusted pick after widening categories in ${labelForInterest(pick.interest)}.`,
        searchedInterests,
        emptyInterests,
        totalCandidates: allCandidates.length,
        widenedSearch: true,
      });
    }

    // 3) Category-specific fallback queries (stays inside user's interest lane)
    const trendingItems = await searchCategoryFallbackQueries(
      primary,
      options.signal,
      options.perCategoryLimit
    );
    const beforeTrending = allCandidates.length;
    mergeCandidates(allCandidates, seen, trendingItems, primary);
    ranked = rankCandidates(allCandidates);
    pick = pickBestCandidate(ranked, ["standard", "relaxed"]);
    if (pick) {
      debugLog("fallback_step_used", {
        step: 3,
        label: "trending_default_queries",
        newResults: allCandidates.length - beforeTrending,
      });
      return buildSuccessResult(pick, ranked, {
        matchType: "next_best_win",
        matchLabel: "Next Best Win",
        matchMessage: `Nothing strong in ${interestLabelList(unique)} right now — ${NO_PERFECT_MATCH_MESSAGE}`,
        pickedReason: "Picked from Savvy’s widened trending search.",
        searchedInterests,
        emptyInterests,
        totalCandidates: allCandidates.length,
        widenedSearch: true,
      });
    }

    // 4) Related interest categories
    const relatedInterests = Array.from(
      new Set(
        unique.flatMap((id) => RELATED_FALLBACK_MAP[id] ?? getInterestConfig(id)?.neighbors ?? [])
      )
    ).filter((id) => !unique.includes(id));

    if (relatedInterests.length > 0) {
      const relatedSearch = await searchInterestSet(relatedInterests, options);
      widened = true;
      searchedInterests = Array.from(
        new Set([...searchedInterests, ...relatedSearch.searchedInterests])
      );
      emptyInterests = [...emptyInterests, ...relatedSearch.emptyInterests];
      const beforeRelated = allCandidates.length;
      for (const c of relatedSearch.candidates) {
        const id = listingIdentity(c.listing);
        if (seen.has(id)) continue;
        seen.add(id);
        allCandidates.push(c);
      }
      ranked = rankCandidates(allCandidates);
      pick = pickBestCandidate(ranked, ["standard", "relaxed"]);
      if (pick) {
        debugLog("fallback_step_used", {
          step: 4,
          label: "related_category",
          newResults: allCandidates.length - beforeRelated,
        });
        return buildSuccessResult(pick, ranked, {
          matchType: "next_best_win",
          matchLabel: "Next Best Win",
          matchMessage: `Nothing strong in ${interestLabelList(unique)} — found your next best win nearby.`,
          pickedReason: `Closest strong option in related category ${labelForInterest(pick.interest)}.`,
          searchedInterests,
          emptyInterests,
          totalCandidates: allCandidates.length,
          widenedSearch: true,
        });
      }
    }

    // 5) Quick Snipes + Trending global lanes
    const quickSnipesItems = await searchQuickSnipesGlobal(
      primary,
      options.signal,
      options.perCategoryLimit
    );
    const trendingGlobalItems = await searchTrendingGlobal(
      primary,
      options.signal,
      options.perCategoryLimit
    );
    mergeCandidates(allCandidates, seen, quickSnipesItems, primary);
    mergeCandidates(allCandidates, seen, trendingGlobalItems, primary);
    ranked = rankCandidates(allCandidates);
    pick = pickBestCandidate(ranked, ["standard", "relaxed"]);
    if (pick) {
      debugLog("fallback_step_used", {
        step: 5,
        label: "global_next_best_win",
        quickSnipesResults: quickSnipesItems.length,
        trendingResults: trendingGlobalItems.length,
      });
      return buildSuccessResult(pick, ranked, {
        matchType: "global_next_best_win",
        matchLabel: "Global Next Best Win",
        matchMessage: `Nothing strong in ${interestLabelList(unique)} — here is the strongest global win.`,
        pickedReason: `Strongest deal from Quick Snipes / Trending in ${labelForInterest(pick.interest)}.`,
        searchedInterests,
        emptyInterests,
        totalCandidates: allCandidates.length,
        widenedSearch: true,
      });
    }

    // 6) Last resort — closest validated direct listings only (no search-page mocks)
    debugLog("fallback_step_used", {
      step: 6,
      label: "validated_closest_options",
      totalResults: allCandidates.length,
    });
    const displayable = ranked.filter((c) => isRenderableListing(c.listing));
    if (displayable.length > 0) {
      return buildSuccessResult(displayable[0], displayable, {
        matchType: "closest_strong_match",
        matchLabel: "Closest Strong Match",
        matchMessage: NO_PERFECT_MATCH_MESSAGE,
        pickedReason: "Strongest direct listing after full fallback ladder.",
        searchedInterests,
        emptyInterests,
        totalCandidates: allCandidates.length,
        widenedSearch: true,
      });
    }

    return {
      pick: null,
      alternates: [],
      matchType: "watching",
      matchLabel: "Savvy Watching",
      matchMessage: NO_PERFECT_MATCH_MESSAGE,
      pickedReason: "No direct listings passed quality checks yet.",
      searchedInterests,
      emptyInterests,
      totalCandidates: allCandidates.length,
      widenedSearch: true,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    debugLog("best_move_fatal", { error: message });
    return {
      pick: null,
      alternates: [],
      matchType: "watching",
      matchLabel: "Savvy Watching",
      matchMessage: NO_PERFECT_MATCH_MESSAGE,
      pickedReason: "Live search hit an error — try again in a moment.",
      searchedInterests: unique,
      emptyInterests: unique,
      totalCandidates: 0,
      widenedSearch: true,
    };
  }
}

export function interestLabelList(ids: ReadonlyArray<InterestId>): string {
  if (!ids.length) return "";
  if (ids.length === 1) return labelForInterest(ids[0]);
  if (ids.length === 2) return `${labelForInterest(ids[0])} & ${labelForInterest(ids[1])}`;
  const head = ids.slice(0, -1).map(labelForInterest).join(", ");
  return `${head} & ${labelForInterest(ids[ids.length - 1])}`;
}
