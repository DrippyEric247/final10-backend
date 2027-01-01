/**
 * Savvy Intelligent Search Ladder V1.
 * Native deterministic fallbacks. Never relaxes user hard constraints.
 * One hunt counts as one standard search; later stages reuse the same hunt id.
 */

import { isGenericAccessoryListing, listingPurchaseFormats, totalPurchaseCost } from './bestMoveSelection';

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

  return '';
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
    const failed = reasons.filter(Boolean);
    why = failed.length
      ? `Best Move did not keep suitable verified results (${failed.join('; ')}). Savvy Scout advanced to ${stageLabel} without changing your filters.`
      : `Best Move did not keep suitable verified results, so Savvy Scout advanced to ${stageLabel} without changing your filters.`;
  }

  if (searchFailed && stageReached === 'market_awareness') {
    why = 'Live marketplace search failed or returned no suitable verified listings. Fallback guidance below is not live inventory.';
  }

  const honesty =
    stageReached === 'market_awareness'
      ? 'Market Awareness is non-live guidance. Final10 has not verified prices, stock, completed sales, or partnerships on those sites.'
      : mock
        ? 'Sample listings are not labeled as live.'
        : 'Auction bids and Buy It Now totals stay labeled as listed. Savings appear only when market evidence is credible.';

  return {
    stageReached,
    stageLabel,
    stagesTried,
    coverage,
    why,
    honesty,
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

  for (const stage of SEARCH_LADDER_STAGES) {
    if (stage === 'market_awareness') break;
    stagesTried.push(stage);
    const listingMode = listingModeForLadderStage(stage);
    let loaded = evidenceByMode.get(listingMode);

    if (!loaded && stage !== 'best_move') {
      const mixed = evidenceByMode.get('mixed');
      if (mixed && !mixed.failed && mixed.items.length) {
        const reused = filterListingsForStage(mixed.items, { stage, query, constraints });
        if (reused.length) {
          return {
            requestedMode: 'best_move',
            stageReached: stage,
            listingMode,
            items: reused,
            stagesTried,
            reasons,
            searchFailed: false,
            mock: mixed.mock,
            payload: mixed.payload,
            explanation: explainLadderOutcome({
              requestedMode: 'best_move',
              stageReached: stage,
              stagesTried,
              reasons,
              verifiedCount: reused.length,
              mock: mixed.mock,
            }),
            accounting,
          };
        }
      }
    }

    loaded = await loadMode(listingMode, stage);
    lastPayload = loaded.payload;
    lastMock = loaded.mock;
    if (loaded.failed) {
      anyFailure = true;
      reasons.push(`${stage}:${loaded.error || 'search_failed'}`);
      continue;
    }

    const items = filterListingsForStage(loaded.items, { stage, query, constraints });
    if (items.length) {
      if (stage !== 'best_move' && !reasons.length) {
        reasons.push('best_move_insufficient');
      }
      return {
        requestedMode: 'best_move',
        stageReached: stage,
        listingMode,
        items,
        stagesTried,
        reasons,
        searchFailed: false,
        mock: loaded.mock,
        payload: loaded.payload,
        explanation: explainLadderOutcome({
          requestedMode: 'best_move',
          stageReached: stage,
          stagesTried,
          reasons,
          verifiedCount: items.length,
          mock: loaded.mock,
        }),
        accounting,
      };
    }
    reasons.push(`${stage}:no_suitable_verified_results`);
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
