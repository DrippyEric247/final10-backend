/**
 * Savvy Intelligent Search Ladder V1.
 * Native deterministic fallbacks. Never relaxes user hard constraints.
 * One hunt counts as one standard search; later stages reuse the same hunt id.
 */

import {
  assessListingRelevance,
  isGenericAccessoryListing,
  listingPurchaseFormats,
  scoreBestMoveListing,
  totalPurchaseCost,
} from './bestMoveSelection';
import { isBestMoveDisplayable } from './bestMoveListingValidation';

function listingKey(item) {
  return String(item?.listingId || item?.itemId || item?.id || '');
}

export const SEARCH_LADDER_STAGES = Object.freeze([
  'best_move',
  'buy_now',
  'auction',
  'all',
  'market_awareness',
]);

export const LADDER_STAGE_LABELS = Object.freeze({
  best_move: 'Best Move (Beta)',
  buy_now: 'Buy It Now',
  auction: 'Auctions',
  all: 'All Listings',
  market_awareness: 'Market Awareness',
});

export const MAX_LADDER_LISTING_REQUESTS = 4;
/** Matches Scout Deal Pack capacity. Do not invent a separate pack count. */
export const DEAL_PACK_CAPACITY = 6;

const INTERNAL_REASON_RE = /^[a-z0-9_.:-]+$/i;

export function customerFacingLadderReason(reason) {
  const raw = String(reason || '').trim();
  if (!raw) return '';
  const separator = raw.indexOf(':');
  const stage = separator >= 0 ? raw.slice(0, separator) : '';
  const detail = separator >= 0 ? raw.slice(separator + 1) : raw;
  const stageLabel = LADDER_STAGE_LABELS[stage] || '';

  if (detail === 'no_verified_best_moves' || raw === 'no_verified_best_moves') {
    return 'No verified Best Moves matched this hunt.';
  }
  if (detail === 'supplemented_from_mixed' || raw === 'best_move:supplemented_from_mixed') {
    return 'Eligible listings from the first search were added to help fill the pack.';
  }
  if (raw === 'best_move_pack_underfilled' || detail === 'best_move_pack_underfilled') {
    return 'Best Move did not fill the pack, so eligible listings from later stages were added.';
  }
  if (detail === 'no_suitable_verified_results' || raw === 'no_suitable_verified_results') {
    if (stage === 'buy_now') return 'No eligible Buy It Now listings remained.';
    if (stage === 'auction') return 'No eligible auction listings remained.';
    if (stage === 'all') return 'No eligible listings remained in All Listings.';
    return 'No suitable verified listings remained.';
  }
  if (detail === 'request_bound' || raw === 'request_bound') {
    return stageLabel
      ? `${stageLabel} search stopped at the hunt request limit.`
      : 'Search stopped at the hunt request limit.';
  }
  if (detail === 'search_failed' || raw === 'search_failed' || /fail/i.test(detail)) {
    return stageLabel ? `Live ${stageLabel} search did not complete.` : 'Live marketplace search did not complete.';
  }
  if (INTERNAL_REASON_RE.test(raw) && /[_:]/.test(raw)) {
    return stageLabel
      ? `${stageLabel} did not add more eligible listings.`
      : 'A later search stage did not add more eligible listings.';
  }
  return raw;
}

export function customerFacingLadderReasons(reasons = []) {
  const seen = new Set();
  const out = [];
  for (const reason of Array.isArray(reasons) ? reasons : []) {
    const text = customerFacingLadderReason(reason);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    out.push(text);
  }
  return out;
}

const REPLICA_RE = /\b(replica|unauthorized(?:\s+copy)?|counterfeit|fake|1\s*:\s*1|ua\s+batch)\b/i;
const ACCESSORY_QUERY_RE = /\b(cable|cord|adapter|adaptor|charger|laces?|insole|box only|empty box|strap|band)\b/i;
const ACCESSORY_TITLE_RE = /\b(replacement\s+laces?|laces only|insoles? only|empty box|box only)\b/i;

export function listingModeForLadderStage(stage) {
  if (stage === 'buy_now') return 'buy_now';
  if (stage === 'auction') return 'auction';
  return 'mixed';
}

export function nextLadderStage(stage) {
  const index = SEARCH_LADDER_STAGES.indexOf(stage);
  if (index < 0 || index >= SEARCH_LADDER_STAGES.length - 1) return null;
  return SEARCH_LADDER_STAGES[index + 1];
}

export function dedupeListings(items) {
  const seen = new Set();
  const out = [];
  for (const item of Array.isArray(items) ? items : []) {
    const key = listingKey(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

function listingText(item) {
  const aspects = [];
  const rawAspects = item?.localizedAspects || item?.aspects || item?.itemAspects;
  if (Array.isArray(rawAspects)) {
    rawAspects.forEach((row) => {
      if (!row) return;
      if (typeof row === 'string') aspects.push(row);
      else aspects.push(`${row.name || row.localizedName || ''} ${row.value || row.localizedValue || ''}`);
    });
  } else if (rawAspects && typeof rawAspects === 'object') {
    Object.entries(rawAspects).forEach(([name, value]) => {
      aspects.push(`${name} ${Array.isArray(value) ? value.join(' ') : value}`);
    });
  }
  return [
    item?.title,
    item?.condition,
    item?.size,
    item?.brand,
    item?.model,
    item?.primaryCategoryName,
    item?.categoryName,
    ...aspects,
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function parseAspectFilter(aspectFilter) {
  return String(aspectFilter || '')
    .split('|')
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const idx = part.indexOf(':');
      if (idx < 0) return { name: '', value: part };
      return { name: part.slice(0, idx).trim(), value: part.slice(idx + 1).trim() };
    })
    .filter((row) => row.value);
}

function queryRequestsReplica(query) {
  return REPLICA_RE.test(String(query || ''));
}

function queryRequestsAccessory(query) {
  return ACCESSORY_QUERY_RE.test(String(query || ''));
}

function conditionMatches(item, conditionIds) {
  const wanted = String(conditionIds || '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (!wanted.length) return true;
  const id = String(item?.conditionId || item?.conditionID || '').trim();
  if (id && wanted.includes(id)) return true;
  const text = String(item?.condition || '').toLowerCase();
  if (!text) return false;
  return wanted.some((code) => {
    if (code === '1000') return /\bnew\b/.test(text) && !/other|without/.test(text);
    if (code === '3000') return /used|pre-?owned|preowned/.test(text);
    if (code === '7000') return /part/.test(text);
    return false;
  });
}

function budgetStatus(item, constraints = {}) {
  const minPrice = Number(constraints.minPrice);
  const maxPrice = Number(constraints.maxPrice);
  const hasMin = Number.isFinite(minPrice) && minPrice > 0;
  const hasMax = Number.isFinite(maxPrice) && maxPrice > 0;
  if (!hasMin && !hasMax) return { ok: true, shippingKnown: true, total: null };

  const cost = totalPurchaseCost(item);
  if (!cost) return { ok: false, reason: 'missing_price', shippingKnown: false, total: null };

  const comparable = cost.shippingKnown ? cost.total : cost.price;
  if (hasMax && comparable > maxPrice) {
    return { ok: false, reason: 'over_budget', shippingKnown: cost.shippingKnown, total: cost.total };
  }
  if (hasMin && comparable < minPrice) {
    return { ok: false, reason: 'under_budget', shippingKnown: cost.shippingKnown, total: cost.total };
  }
  return {
    ok: true,
    shippingKnown: cost.shippingKnown,
    total: cost.total,
    unverifiedShipping: Boolean(hasMax && !cost.shippingKnown),
  };
}

export function listingViolatesHardConstraints(item, constraints = {}, query = '') {
  if (!item) return 'missing_item';
  if (item.mock || item.isSynthetic || /^f10-mock-/i.test(String(item.itemId || item.id || ''))) {
    return 'mock_listing';
  }

  const title = String(item.title || '');
  if (!queryRequestsReplica(query) && REPLICA_RE.test(title)) return 'replica';
  if (!queryRequestsAccessory(query) && (isGenericAccessoryListing(title, query) || ACCESSORY_TITLE_RE.test(title))) {
    return 'accessory';
  }

  const budget = budgetStatus(item, constraints);
  if (!budget.ok) return budget.reason;

  if (!conditionMatches(item, constraints.conditionIds)) return 'condition';

  const haystack = listingText(item);
  for (const aspect of parseAspectFilter(constraints.aspectFilter)) {
    if (!haystack.includes(String(aspect.value).toLowerCase())) return 'variant';
  }
  if (constraints.size && !haystack.includes(String(constraints.size).toLowerCase())) return 'size';
  if (constraints.normalizedBrand && !haystack.includes(String(constraints.normalizedBrand).toLowerCase())) {
    return 'brand';
  }
  if (constraints.normalizedModel && !haystack.includes(String(constraints.normalizedModel).toLowerCase())) {
    return 'model';
  }

  if (constraints.requireAuthenticity) {
    const eligible =
      item.authenticationStatus === 'CONFIRMED_ELIGIBLE' ||
      item.authenticityGuaranteeStatus === 'eligible';
    if (!eligible) return 'authenticity';
  }

  const formats = listingPurchaseFormats(item);
  const seconds = Number(item.secondsRemaining);
  if (formats.isAuction && !formats.isBuyNow && Number.isFinite(seconds) && seconds <= 0) {
    return 'expired';
  }

  return '';
}

export function isVerifiedBestMoveCandidate(item, query = '') {
  if (!item) return false;
  if (!isBestMoveDisplayable(item, { requireTrust: true, log: false, query })) return false;
  return Boolean(scoreBestMoveListing(item, { query }).genuine);
}

export function isPackEligibleListing(item, { query = '', constraints = {}, stage = 'all' } = {}) {
  if (listingViolatesHardConstraints(item, constraints, query)) return false;
  const relevance = assessListingRelevance(item, { query });
  if (!relevance.eligible) return false;
  const format = listingPurchaseFormats(item);
  if (stage === 'buy_now') return format.isBuyNow;
  if (stage === 'auction') return format.isAuction;
  return true;
}

export function packFillBadge(item) {
  if (item?.packFill?.verifiedBestMove) return 'Verified Best Move';
  if (item?.packFill?.badge) return item.packFill.badge;
  const format = listingPurchaseFormats(item);
  if (format.isAuction && format.isBuyNow) return 'Auction + Buy It Now listing';
  if (format.isAuction) return 'Auction listing';
  if (format.isBuyNow) return 'Buy It Now listing';
  return 'General listing';
}

function stampPackFill(item, { verifiedBestMove, sourceStage, order }) {
  const format = listingPurchaseFormats(item);
  let badge = 'General listing';
  if (verifiedBestMove) badge = 'Verified Best Move';
  else if (format.isAuction && format.isBuyNow) badge = 'Auction + Buy It Now listing';
  else if (format.isAuction) badge = 'Auction listing';
  else if (format.isBuyNow) badge = 'Buy It Now listing';
  return {
    ...item,
    packFill: {
      verifiedBestMove: Boolean(verifiedBestMove),
      sourceStage,
      order,
      badge,
    },
  };
}

export function filterListingsForStage(items, { stage, query = '', constraints = {} } = {}) {
  const unique = dedupeListings(items);
  return unique.filter((item) => {
    if (listingViolatesHardConstraints(item, constraints, query)) return false;
    const format = listingPurchaseFormats(item);
    if (stage === 'buy_now') return format.isBuyNow;
    if (stage === 'auction') return format.isAuction;
    return true;
  });
}

export function stageHasSuitableResults(stage, items, context = {}) {
  const eligible = filterListingsForStage(items, { ...context, stage });
  if (stage === 'market_awareness') return false;
  return eligible.length > 0;
}

export function explainLadderOutcome({
  requestedMode = 'best_move',
  stageReached = 'best_move',
  stagesTried = [],
  reasons = [],
  verifiedCount = 0,
  verifiedBestMoveCount = 0,
  packCapacity = DEAL_PACK_CAPACITY,
  mock = false,
  searchFailed = false,
} = {}) {
  const stageLabel = LADDER_STAGE_LABELS[stageReached] || stageReached;
  const coverage = mock
    ? 'These results are not live marketplace listings.'
    : verifiedCount > 0
      ? `Verified marketplace coverage: ${verifiedCount} live eBay listing${verifiedCount === 1 ? '' : 's'}. Final10 has not verified other marketplaces.`
      : 'No verified live eBay listings remained for this hunt.';

  let why = 'Best Move is the default hunt. Rankings use listing evidence rather than price alone.';
  if (requestedMode !== 'best_move') {
    why = `You chose ${LADDER_STAGE_LABELS[requestedMode] || requestedMode}. Manual mode stays in place.`;
  } else if (stageReached !== 'best_move') {
    const failed = customerFacingLadderReasons(reasons);
    why = failed.length
      ? `Best Move did not fill the deal pack. ${failed.join(' ')} Savvy Scout kept verified Best Moves first and added eligible listings from ${stageLabel} without changing your filters.`
      : `Best Move did not fill the deal pack, so Savvy Scout kept verified Best Moves first and added eligible listings from ${stageLabel} without changing your filters.`;
  }

  if (searchFailed && stageReached === 'market_awareness') {
    why = 'Live marketplace search failed or returned no suitable verified listings. Fallback guidance below is not live inventory.';
  }

  const honesty =
    stageReached === 'market_awareness'
      ? 'Market Awareness is non-live guidance. Final10 has not verified prices, stock, completed sales, or partnerships on those sites.'
      : mock
        ? 'Sample listings are not labeled as live.'
        : 'Verified Best Moves stay labeled separately from general Buy It Now or auction listings. Auction bids and Buy It Now totals stay labeled as listed. Savings appear only when market evidence is credible.';

  const packSummary =
    stageReached === 'market_awareness' || verifiedCount <= 0
      ? ''
      : verifiedCount >= packCapacity
        ? `Deal pack: ${verifiedCount} eligible listing${verifiedCount === 1 ? '' : 's'} for packs of ${packCapacity}. ${verifiedBestMoveCount} verified Best Move${verifiedBestMoveCount === 1 ? '' : 's'}.`
        : `Partial deal pack: ${verifiedCount} eligible listing${verifiedCount === 1 ? '' : 's'} of ${packCapacity}. ${verifiedBestMoveCount} verified Best Move${verifiedBestMoveCount === 1 ? '' : 's'}. Remaining slots were not filled with unrelated or unverified inventory.`;

  return {
    stageReached,
    stageLabel,
    stagesTried,
    coverage,
    why,
    honesty,
    packSummary,
    packCapacity,
    verifiedBestMoveCount,
    customerReasons: customerFacingLadderReasons(reasons),
    live: !mock && stageReached !== 'market_awareness' && verifiedCount > 0,
  };
}

function payloadItems(payload) {
  return dedupeListings(payload?.normalizedItems || payload?.items || []);
}

function payloadFailed(payload, error) {
  if (error) return true;
  if (!payload) return true;
  if (payload.mock) return true;
  if (payload.success === false) return true;
  return false;
}

/**
 * Run the search ladder. `fetchListings({ listingMode, ladderStage })` must keep
 * the same hunt constraints on every call.
 */
export async function runSearchLadder({
  requestedMode = 'best_move',
  fetchListings,
  query = '',
  constraints = {},
  huntId = '',
} = {}) {
  const accounting = {
    huntId: String(huntId || ''),
    searchCount: 1,
    ladderRequests: 0,
  };
  const stagesTried = [];
  const reasons = [];
  const evidenceByMode = new Map();

  const loadMode = async (listingMode, ladderStage) => {
    const cached = evidenceByMode.get(listingMode);
    if (cached && !cached.failed) return cached;
    if (cached && cached.failed && cached.retried) return cached;
    if (accounting.ladderRequests >= MAX_LADDER_LISTING_REQUESTS) {
      const skipped = { items: [], failed: true, mock: false, error: 'request_bound', payload: null, retried: true };
      evidenceByMode.set(listingMode, skipped);
      return skipped;
    }
    accounting.ladderRequests += 1;
    try {
      const payload = await fetchListings({
        listingMode,
        ladderStage,
        huntId: accounting.huntId,
      });
      const failed = payloadFailed(payload);
      const row = {
        items: failed ? [] : payloadItems(payload),
        failed,
        mock: Boolean(payload?.mock),
        error: failed ? payload?.code || payload?.message || 'search_failed' : '',
        payload: payload || null,
        retried: Boolean(cached?.failed),
      };
      evidenceByMode.set(listingMode, row);
      return row;
    } catch (error) {
      const row = {
        items: [],
        failed: true,
        mock: false,
        error: error?.code || error?.message || 'search_failed',
        payload: null,
        retried: Boolean(cached?.failed),
      };
      evidenceByMode.set(listingMode, row);
      return row;
    }
  };

  if (requestedMode && requestedMode !== 'best_move') {
    const listingMode = listingModeForLadderStage(requestedMode === 'all' ? 'all' : requestedMode);
    const loaded = await loadMode(listingMode, requestedMode);
    const items = filterListingsForStage(loaded.items, {
      stage: requestedMode === 'auction' ? 'auction' : requestedMode === 'buy_now' ? 'buy_now' : 'all',
      query,
      constraints,
    });
    const stageReached = items.length ? requestedMode : 'market_awareness';
    stagesTried.push(requestedMode);
    if (!items.length) {
      stagesTried.push('market_awareness');
      reasons.push(loaded.failed ? loaded.error || 'search_failed' : 'no_suitable_verified_results');
    }
    return {
      requestedMode,
      stageReached,
      listingMode: items.length ? listingMode : 'mixed',
      items,
      stagesTried,
      reasons,
      searchFailed: loaded.failed && !items.length,
      mock: loaded.mock,
      payload: loaded.payload,
      explanation: explainLadderOutcome({
        requestedMode,
        stageReached,
        stagesTried,
        reasons,
        verifiedCount: items.length,
        mock: loaded.mock,
        searchFailed: loaded.failed,
      }),
      accounting,
    };
  }

  let lastPayload = null;
  let lastMock = false;
  let anyFailure = false;
  const collected = [];
  const seen = new Set();
  let lastContributingStage = 'best_move';

  const addPackItems = (items, stage, { verifiedOnly = false } = {}) => {
    let added = 0;
    for (const item of Array.isArray(items) ? items : []) {
      const key = listingKey(item);
      if (!key || seen.has(key)) continue;
      if (!isPackEligibleListing(item, { stage, query, constraints })) continue;
      const verified = isVerifiedBestMoveCandidate(item, query);
      if (verifiedOnly && !verified) continue;
      seen.add(key);
      collected.push(
        stampPackFill(item, {
          verifiedBestMove: verified,
          sourceStage: verified ? 'best_move' : stage,
          order: collected.length,
        })
      );
      added += 1;
      if (!verified) lastContributingStage = stage;
      else if (lastContributingStage === 'best_move') lastContributingStage = 'best_move';
    }
    return added;
  };

  const packFull = () => collected.length >= DEAL_PACK_CAPACITY;

  for (const stage of SEARCH_LADDER_STAGES) {
    if (stage === 'market_awareness') break;
    if (packFull()) break;
    stagesTried.push(stage);
    const listingMode = listingModeForLadderStage(stage);

    if (stage !== 'best_move') {
      const mixed = evidenceByMode.get('mixed');
      if (mixed && !mixed.failed && mixed.items.length) {
        addPackItems(mixed.items, stage);
        if (packFull()) break;
      }
    }

    const loaded = await loadMode(listingMode, stage);
    lastPayload = loaded.payload || lastPayload;
    lastMock = loaded.mock || lastMock;
    if (loaded.failed) {
      anyFailure = true;
      reasons.push(`${stage}:${loaded.error || 'search_failed'}`);
      continue;
    }

    if (stage === 'best_move') {
      const verifiedAdded = addPackItems(loaded.items, stage, { verifiedOnly: true });
      if (!verifiedAdded) reasons.push('best_move:no_verified_best_moves');
      if (!packFull()) {
        const supplemented = addPackItems(loaded.items, 'all');
        if (supplemented) reasons.push('best_move:supplemented_from_mixed');
      }
    } else {
      const added = addPackItems(loaded.items, stage);
      if (!added) reasons.push(`${stage}:no_suitable_verified_results`);
      else if (!reasons.includes('best_move_pack_underfilled')) reasons.push('best_move_pack_underfilled');
    }
  }

  if (collected.length) {
    const verifiedCount = collected.filter((item) => item.packFill?.verifiedBestMove).length;
    const supplemented = collected.some((item) => !item.packFill?.verifiedBestMove);
    const stageReached = supplemented ? lastContributingStage : 'best_move';
    const listingMode =
      collected.every((item) => listingPurchaseFormats(item).isBuyNow && !listingPurchaseFormats(item).isAuction)
        ? 'buy_now'
        : collected.every((item) => listingPurchaseFormats(item).isAuction && !listingPurchaseFormats(item).isBuyNow)
          ? 'auction'
          : 'mixed';
    return {
      requestedMode: 'best_move',
      stageReached,
      listingMode,
      items: collected,
      stagesTried,
      reasons,
      searchFailed: false,
      mock: lastMock,
      payload: lastPayload,
      packCapacity: DEAL_PACK_CAPACITY,
      verifiedBestMoveCount: verifiedCount,
      explanation: explainLadderOutcome({
        requestedMode: 'best_move',
        stageReached,
        stagesTried,
        reasons,
        verifiedCount: collected.length,
        verifiedBestMoveCount: verifiedCount,
        packCapacity: DEAL_PACK_CAPACITY,
        mock: lastMock,
      }),
      accounting,
    };
  }

  stagesTried.push('market_awareness');
  return {
    requestedMode: 'best_move',
    stageReached: 'market_awareness',
    listingMode: 'mixed',
    items: [],
    stagesTried,
    reasons,
    searchFailed: anyFailure,
    mock: lastMock,
    payload: lastPayload,
    explanation: explainLadderOutcome({
      requestedMode: 'best_move',
      stageReached: 'market_awareness',
      stagesTried,
      reasons,
      verifiedCount: 0,
      mock: lastMock,
      searchFailed: anyFailure,
    }),
    accounting,
  };
}
