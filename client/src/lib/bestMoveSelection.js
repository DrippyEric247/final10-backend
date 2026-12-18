/**
 * Best Move winner selection.
 * Relevance is a gate. Discount points apply only when market evidence is credible.
 * Missing seller, shipping, bid, or market fields add nothing.
 */

import {
  inferCategoryFromQuery,
  normalizeBestMoveCategory,
  NO_PERFECT_MATCH_MESSAGE,
} from './bestMoveFallbackConfig';
import { isBestMoveDisplayable, titleMatchesCategory } from './bestMoveListingValidation';
import { normalizeInterestCategory } from './categoryInterestProfiles';
import {
  assessCounterfeitRisk,
  AUTHENTICATION_STATUS,
  detectBuyerProtectionVertical,
  isBuyerProtectionSensitiveVertical,
} from '@savvy/core/intelligence';
import { acquisitionFromListing } from './scoutIntelligence/couponAcquisition';
import {
  NO_RESELL_MESSAGE as NO_RESELL_OPPORTUNITY_MESSAGE,
  scoreResellOpportunity,
} from './scoutIntelligence/resellIntelligence';

export { NO_RESELL_OPPORTUNITY_MESSAGE };

export const NO_SUITABLE_BEST_MOVE_MESSAGE =
  'No suitable Best Move matches this search yet.';

const STOPWORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'for', 'with', 'from', 'your', 'new', 'used',
  'buy', 'deal', 'deals', 'best', 'lot', 'item', 'inch', 'in',
]);

const CATEGORY_ONLY_WORDS = new Set([
  'gaming', 'game', 'games', 'electronics', 'tech', 'fashion', 'sneakers',
  'sneaker', 'collectibles', 'collectible', 'auto', 'automotive', 'luxury', 'home',
]);

const BROAD_CATEGORIES = new Set(['electronics', 'tech']);

const KNOWN_CATEGORIES = new Set([
  'gaming', 'auto', 'home', 'electronics', 'fashion', 'sneakers', 'luxury', 'collectibles',
]);

const ACCESSORY_RE =
  /\b(ac\s+power\s+cable|power\s+cable|power\s+cord|hdmi\s+cable|usb\s+cable|charging\s+cable|display\s+cable|cable|cord|adapter|adaptor|charger|power\s+brick|manual|sticker|decal|skin|dust\s+cover)\b/i;

const ACCESSORY_LEAD_RE =
  /^(?:replacement\s+|genuine\s+|oem\s+|new\s+|used\s+)*(?:ac\s+)?(?:power\s+|hdmi\s+|usb\s+|charging\s+|display\s+)?(?:cable|cord|adapter|adaptor|charger)\b/i;

const DEVICE_BEFORE_ACCESSORY_RE =
  /\b(desktop|tower|laptop|notebook|console|computer|gpu|graphics\s+card|playstation|xbox|nintendo)\b/i;

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

export function significantTokens(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 2 && !STOPWORDS.has(token));
}

export function expansionPreservesIntent(originalQuery, nextQuery) {
  const original = significantTokens(originalQuery).filter((token) => !CATEGORY_ONLY_WORDS.has(token));
  if (!original.length) return true;
  const next = new Set(significantTokens(nextQuery));
  const overlap = original.filter((token) => next.has(token));
  const needed = Math.min(2, original.length);
  return overlap.length >= needed;
}

function productTokens(query) {
  return significantTokens(query).filter((token) => !CATEGORY_ONLY_WORDS.has(token));
}

function queryRequestsAccessory(query) {
  return ACCESSORY_RE.test(String(query || ''));
}

export function isGenericAccessoryListing(title, query = '') {
  if (queryRequestsAccessory(query)) return false;
  const text = String(title || '').trim();
  if (!ACCESSORY_RE.test(text)) return false;
  if (/\b(for|compatible\s+with|fits|replacement|replaces)\b/i.test(text)) return true;
  if (ACCESSORY_LEAD_RE.test(text)) return true;
  const accessoryAt = text.search(ACCESSORY_RE);
  const deviceAt = text.search(DEVICE_BEFORE_ACCESSORY_RE);
  if (deviceAt === -1) return true;
  return accessoryAt !== -1 && accessoryAt < deviceAt;
}

function canonicalCategory(value) {
  const normalized = normalizeInterestCategory(normalizeBestMoveCategory(value) || value);
  if (!normalized || normalized === 'all') return '';
  if (normalized === 'tech') return 'electronics';
  return KNOWN_CATEGORIES.has(normalized) ? normalized : '';
}

function intentCategory(query, category) {
  const fromQuery = canonicalCategory(inferCategoryFromQuery(query));
  const fromArg = canonicalCategory(category);
  if (fromQuery && (!fromArg || BROAD_CATEGORIES.has(fromArg))) return fromQuery;
  return fromArg || fromQuery || '';
}

function explicitListingCategory(item) {
  const raw = item?.categoryName || item?.category || item?.primaryCategoryName || '';
  const direct = canonicalCategory(raw);
  if (direct) return direct;
  const inferred = canonicalCategory(inferCategoryFromQuery(String(raw)));
  return inferred || '';
}

function categoriesConflict(intent, listingCategory) {
  if (!intent || !listingCategory || intent === listingCategory) return false;
  if (BROAD_CATEGORIES.has(intent) || BROAD_CATEGORIES.has(listingCategory)) return false;
  return true;
}

export function assessListingRelevance(item, { query = '', category = '' } = {}) {
  const title = String(item?.title || '');
  const intent = intentCategory(query, category);
  const listingCategory = explicitListingCategory(item);

  if (title.trim().length < 4) {
    return { eligible: false, score: 0, reason: 'missing_title', intent };
  }

  if (isGenericAccessoryListing(title, query)) {
    return { eligible: false, score: 0, reason: 'generic_accessory', intent };
  }

  if (categoriesConflict(intent, listingCategory)) {
    return { eligible: false, score: 0, reason: 'category_mismatch', intent, listingCategory };
  }

  const required = productTokens(query);
  if (required.length) {
    const haystack = new Set(significantTokens(title));
    const hits = required.filter((token) => haystack.has(token));
    const needed = required.length <= 3 ? required.length : Math.ceil(required.length * 0.6);
    if (hits.length < needed) {
      return {
        eligible: false,
        score: Math.round((hits.length / required.length) * 40),
        reason: 'query_mismatch',
        intent,
      };
    }
    const ratio = hits.length / required.length;
    return {
      eligible: true,
      score: Math.round(70 + ratio * 30),
      reason: 'query_match',
      intent,
      queryMatched: true,
    };
  }

  if (intent) {
    if (!titleMatchesCategory(title, intent)) {
      return { eligible: false, score: 0, reason: 'category_title_mismatch', intent };
    }
    return { eligible: true, score: 80, reason: 'category_match', intent, categoryMatched: true };
  }

  return { eligible: true, score: 50, reason: 'unscoped', intent: '' };
}

function listingPrice(item) {
  const candidates = [item?.buyNowPrice, item?.currentBidPrice, item?.currentBid, item?.price];
  for (const candidate of candidates) {
    const value = Number(candidate);
    if (Number.isFinite(value) && value > 0) return value;
  }
  return null;
}

export function trueAcquisitionBreakdown(item, options = {}) {
  return acquisitionFromListing(item, options);
}

export function totalPurchaseCost(item) {
  const price = listingPrice(item);
  if (price == null) return null;
  const free = Boolean(item?.freeShipping || item?.shippingFree);
  const rawShipping = Number(item?.shippingCost);
  const shippingKnown = free || (Number.isFinite(rawShipping) && rawShipping >= 0);
  const shipping = !shippingKnown ? null : free ? 0 : rawShipping;
  const listTotal = shipping == null ? price : price + shipping;
  const couponAdjusted = acquisitionFromListing(item);
  const couponTotal =
    couponAdjusted.acquisitionBeforeTax ??
    couponAdjusted.acquisitionTotal ??
    null;
  const useCoupon =
    couponAdjusted.coupon &&
    (couponAdjusted.applied || couponAdjusted.itemDiscount > 0) &&
    couponTotal != null &&
    shippingKnown;
  return {
    price,
    shipping,
    total: useCoupon ? couponTotal : listTotal,
    listTotal,
    shippingKnown,
    coupon: couponAdjusted.coupon ? couponAdjusted : null,
    couponApplied: Boolean(useCoupon && couponAdjusted.applied),
  };
}

export function assessMarketEvidence(item) {
  const market = Number(item?.marketValue);
  const cost = totalPurchaseCost(item);
  const confidence = String(item?.marketConfidence || item?.marketStats?.confidence || '').toLowerCase();
  const countRaw = item?.marketStats?.count ?? item?.marketCompCount;
  const count = Number(countRaw);
  const countKnown = Number.isFinite(count) && count >= 0 && countRaw != null && countRaw !== '';

  if (!Number.isFinite(market) || market <= 0 || !cost) {
    return {
      quality: 'missing',
      credible: false,
      savings: 0,
      savingsPct: 0,
      totalCost: cost?.total ?? null,
      shippingKnown: Boolean(cost?.shippingKnown),
    };
  }

  const savings = market - cost.total;
  const savingsPct = (savings / market) * 100;
  let quality = 'weak';
  if (confidence === 'high') {
    if (countKnown && count < 3) quality = 'weak';
    else if (countKnown && count < 5) quality = 'medium';
    else quality = 'strong';
  } else if (confidence === 'medium') {
    quality = countKnown && count < 3 ? 'weak' : 'medium';
  }

  const absurd = savingsPct >= 85 && quality !== 'strong';
  const credible = (quality === 'strong' || quality === 'medium') && savings > 0 && !absurd;
  return {
    quality: credible ? quality : quality === 'missing' ? 'missing' : 'weak',
    credible,
    savings: credible ? Math.round(savings * 100) / 100 : 0,
    savingsPct: credible ? Math.round(savingsPct * 10) / 10 : 0,
    totalCost: cost.total,
    shippingKnown: cost.shippingKnown,
  };
}

function feedbackCount(item) {
  const seller = item?.seller;
  if (seller && typeof seller === 'object') {
    const nested = Number(seller.feedbackScore ?? seller.feedbackCount);
    if (Number.isFinite(nested)) return nested;
  }
  const flat = Number(item?.sellerFeedbackCount ?? item?.sellerFeedbackScore);
  return Number.isFinite(flat) ? flat : null;
}

function feedbackPercent(item) {
  const seller = item?.seller;
  const raw =
    seller && typeof seller === 'object'
      ? seller.feedbackPercentage ?? seller.positiveFeedbackPercent
      : item?.sellerFeedbackPercent;
  const value = Number(raw);
  return Number.isFinite(value) ? value : null;
}

function conditionPoints(item) {
  const condition = String(item?.condition || '').trim().toLowerCase();
  if (!condition) return { points: 0, label: '' };
  if (condition.includes('part')) return { points: 0, label: item.condition };
  if (condition.includes('new')) return { points: 6, label: item.condition };
  if (condition.includes('refurb') || condition.includes('open box')) return { points: 4, label: item.condition };
  if (condition.includes('used') || condition.includes('pre-owned') || condition.includes('preowned')) {
    return { points: 3, label: item.condition };
  }
  return { points: 2, label: item.condition };
}

export function listingPurchaseFormats(item) {
  const isAuction = Boolean(item?.isAuction);
  const isBuyNow = Boolean(item?.isBuyNow) || (item?.buyNowPrice != null && !isAuction);
  return { isAuction, isBuyNow };
}

function commerceSignals(item, liveTick) {
  let points = 0;
  const notes = [];
  const bidsRaw = item?.bidCount;
  const bids = Number(bidsRaw);
  const bidsKnown = bidsRaw != null && bidsRaw !== '' && Number.isFinite(bids);
  const secondsRaw = Number(item?.secondsRemaining);
  const seconds = Number.isFinite(secondsRaw) ? Math.max(0, secondsRaw - (Number(liveTick) || 0)) : null;
  const { isAuction, isBuyNow } = listingPurchaseFormats(item);

  if (isAuction && !isBuyNow && seconds === 0) {
    return { points: 0, notes, ended: true, bidsKnown, isAuction, isBuyNow };
  }

  if (isAuction && bidsKnown) {
    if (bids >= 1 && bids <= 8) points += 6;
    else if (bids > 8 && bids <= 20) points += 3;
    else if (bids === 0) points += 1;
    notes.push(bids === 1 ? 'Auction has 1 bid' : `Auction has ${bids} bids`);
  }
  if (isAuction && seconds != null && seconds > 0) {
    if (seconds <= 60 * 60) points += 6;
    else if (seconds <= 6 * 60 * 60) points += 4;
    else if (seconds <= 24 * 60 * 60) points += 2;
    const minutes = Math.max(1, Math.round(seconds / 60));
    notes.push(minutes < 120 ? `about ${minutes} minutes left` : `about ${Math.round(minutes / 60)} hours left`);
  }
  if (isBuyNow) {
    const price = Number(item?.buyNowPrice ?? item?.price);
    if (Number.isFinite(price) && price > 0) {
      points += 5;
      notes.push(`Buy It Now price is $${Math.round(price).toLocaleString('en-US')}`);
    }
  }

  return {
    points: Math.min(14, points),
    notes,
    ended: false,
    bidsKnown,
    seconds,
    isAuction,
    isBuyNow,
    solid:
      (isAuction && bidsKnown && seconds != null && seconds > 0) ||
      (isBuyNow && Number(item?.buyNowPrice ?? item?.price) > 0),
  };
}

function completenessPoints(item, conditionLabel) {
  let points = 0;
  if (item?.imageUrl) points += 2;
  if (String(item?.title || '').trim().length >= 12) points += 2;
  if (item?.itemWebUrl || item?.url) points += 2;
  if (conditionLabel) points += 2;
  return points;
}

function sellerNote(item) {
  const count = feedbackCount(item);
  const percent = feedbackPercent(item);
  if (count == null) return '';
  if (percent != null) {
    const pct = percent % 1 === 0 ? percent.toFixed(0) : percent.toFixed(1);
    return `Seller feedback is ${pct}% positive across ${count.toLocaleString('en-US')} ratings.`;
  }
  return `Seller feedback count is ${count.toLocaleString('en-US')}.`;
}

export function scoreBestMoveListing(item, context = {}) {
  const relevance = assessListingRelevance(item, context);
  const market = assessMarketEvidence(item);
  const condition = conditionPoints(item);
  const commerce = commerceSignals(item, context.liveTick || 0);
  const trust = Number(item?.trustScore);
  const trustKnown = Number.isFinite(trust);
  const count = feedbackCount(item);
  const buyerRisk = assessCounterfeitRisk(item, {
    isSynthetic: Boolean(item?.isSynthetic),
    vertical: detectBuyerProtectionVertical(item),
  });
  const risky =
    item?.safeToRecommend === false ||
    item?.trustLevel === 'unverified' ||
    item?.risky === true ||
    buyerRisk.blockBestMove;

  if (!relevance.eligible || commerce.ended || listingPrice(item) == null) {
    return {
      item,
      eligible: false,
      genuine: false,
      score: -1,
      relevance,
      market,
      risky,
      valuePoints: 0,
      savings: 0,
      savingsPct: 0,
      buyerRisk,
    };
  }

  let valuePoints = 0;
  if (market.credible && market.quality === 'strong') valuePoints = Math.min(20, market.savingsPct * 0.25);
  else if (market.credible && market.quality === 'medium') valuePoints = Math.min(10, market.savingsPct * 0.12);

  const trustPoints = trustKnown && count != null ? clamp(trust, 0, 100) * 0.24 : 0;
  let authPoints = 0;
  if (item?.authenticationStatus === AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE || item?.authenticityGuaranteeStatus === 'eligible') {
    authPoints = 10;
  } else if (
    isBuyerProtectionSensitiveVertical(buyerRisk.vertical) &&
    item?.authenticationStatus !== AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE
  ) {
    authPoints = -6;
  }
  const freeShipping = Boolean(item?.freeShipping || item?.shippingFree || Number(item?.shippingCost) === 0);
  const shipPoints = market.shippingKnown ? (freeShipping ? 4 : 2) : 0;

  let score =
    relevance.score * 0.25 +
    valuePoints +
    trustPoints +
    condition.points +
    completenessPoints(item, condition.label) +
    commerce.points +
    authPoints +
    shipPoints;
  if (risky) score *= 0.45;
  else if (buyerRisk.level === 'elevated') score *= 0.72;

  const savingsPath = market.credible && market.savingsPct >= 8;
  const commercePath =
    trustKnown &&
    trust >= 75 &&
    count != null &&
    count >= 10 &&
    Boolean(condition.label) &&
    commerce.solid &&
    market.shippingKnown;
  const sensitive = isBuyerProtectionSensitiveVertical(buyerRisk.vertical);
  const authOk =
    !sensitive ||
    item?.authenticationStatus === AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE ||
    item?.authenticityGuaranteeStatus === 'eligible';
  const genuine =
    !risky &&
    authOk &&
    item?.safeToRecommend === true &&
    trustKnown &&
    trust >= 62 &&
    count != null &&
    count >= 10 &&
    relevance.score >= 70 &&
    (savingsPath || commercePath);

  return {
    item,
    eligible: true,
    genuine,
    score: Math.round(score * 10) / 10,
    relevance,
    market,
    risky,
    valuePoints: Math.round(valuePoints * 10) / 10,
    trustPoints: Math.round(trustPoints * 10) / 10,
    savings: market.savings,
    savingsPct: market.savingsPct,
    marketCredible: market.credible,
    sellerNote: sellerNote(item),
    commerceNotes: commerce.notes,
    conditionLabel: condition.label,
    buyerRisk,
  };
}

export function buildSelectionReason(row, { isFallback = false } = {}) {
  if (!row?.item) return NO_SUITABLE_BEST_MOVE_MESSAGE;
  const parts = [];
  if (isFallback) {
    parts.push('Closest relevant option. This is not a confirmed Best Move.');
  } else {
    parts.push('Best Move from the relevant listings already found.');
  }
  if (row.relevance?.queryMatched) parts.push('The title matches this search.');
  else if (row.relevance?.categoryMatched) parts.push('The listing fits the requested category.');

  if (row.market?.credible) {
    const pct = Math.round(row.market.savingsPct);
    const quality = row.market.quality === 'strong' ? 'high' : 'medium';
    const shipping = row.market.shippingKnown ? ' Total cost includes shipping.' : '';
    parts.push(`About ${pct}% under a ${quality}-confidence market comparison.${shipping}`);
  } else {
    parts.push('Market-price evidence is too weak to call this a bargain.');
  }
  if (row.sellerNote) parts.push(row.sellerNote);
  if (row.commerceNotes?.length) {
    const note = row.commerceNotes.join(', ');
    parts.push(`${note.charAt(0).toUpperCase()}${note.slice(1)}.`);
  }
  if (row.conditionLabel) parts.push(`Condition listed as ${row.conditionLabel}.`);
  if (
    row.item.authenticationStatus === AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE ||
    row.item.authenticityGuaranteeStatus === 'eligible'
  ) {
    parts.push('eBay Authenticity Guarantee is confirmed eligible on this listing.');
  } else if (row.buyerRisk?.showFrontWarning && row.buyerRisk?.headline) {
    parts.push(row.buyerRisk.headline);
  }
  return parts.join(' ');
}

export function selectBestMove(items, context = {}) {
  const scored = (Array.isArray(items) ? items : []).map((item) => scoreBestMoveListing(item, context));
  const eligible = scored
    .filter((row) => row.eligible)
    .sort((a, b) => b.score - a.score || (b.trustPoints || 0) - (a.trustPoints || 0));
  const genuine = eligible.filter((row) => row.genuine);
  const ordered = [...genuine, ...eligible.filter((row) => !row.genuine)];
  const winner = genuine[0] || null;
  const closest = winner ? null : eligible[0] || null;
  const row = winner || closest;
  const kind = winner ? 'best_move' : closest ? 'closest' : 'none';
  const isFallback = kind === 'closest';
  const reason = row
    ? buildSelectionReason(row, { isFallback })
    : NO_SUITABLE_BEST_MOVE_MESSAGE;

  return {
    kind,
    isFallback,
    row,
    item: row?.item || null,
    ordered,
    eligibleRows: eligible,
    score: row?.score ?? null,
    savings: row?.savings ?? 0,
    savingsPct: row?.savingsPct ?? 0,
    marketCredible: Boolean(row?.marketCredible),
    reason,
    message: kind === 'closest' ? NO_PERFECT_MATCH_MESSAGE : kind === 'none' ? NO_SUITABLE_BEST_MOVE_MESSAGE : '',
  };
}

export const NO_QUALIFYING_AUCTION_MESSAGE =
  'No qualifying auction opportunity available right now.';

export const NO_QUALIFYING_BUY_NOW_MESSAGE =
  'No qualifying Buy It Now opportunity available right now.';

function evidenceBand(row) {
  if (!row?.eligible) return 2;
  if (row.genuine && row.sellerNote && !row.risky) return 0;
  if (row.risky || !row.sellerNote) return 2;
  return 1;
}

export function opportunityBand(row) {
  const band = evidenceBand(row);
  if (band === 0) return { id: 'verified', label: 'Verified recommendation' };
  if (band === 1) return { id: 'eligible', label: 'Eligible opportunity' };
  return { id: 'limited', label: 'Limited evidence' };
}

export function compareSavvyRank(a, b) {
  const band = evidenceBand(a) - evidenceBand(b);
  if (band) return band;
  const trust = (b.trustPoints || 0) - (a.trustPoints || 0);
  if (trust) return trust;
  const aValue = a.marketCredible ? a.valuePoints || 0 : 0;
  const bValue = b.marketCredible ? b.valuePoints || 0 : 0;
  if (bValue !== aValue) return bValue - aValue;
  return (b.score || 0) - (a.score || 0);
}

export function explainOpportunityRank(row) {
  if (!row?.item) return '';
  const band = evidenceBand(row);
  const parts = [];
  if (band === 0) {
    parts.push('Verified recommendation based on seller evidence and credible listing signals.');
  } else if (band === 1) {
    parts.push('Eligible opportunity with usable evidence, behind the verified recommendations.');
  } else if (row.risky) {
    parts.push('Lower-confidence opportunity because a material trust concern is disclosed.');
  } else {
    parts.push('Lower-confidence opportunity because seller evidence is incomplete.');
  }
  if (row.sellerNote) parts.push(row.sellerNote);
  else parts.push('Seller reputation unavailable.');
  if (row.market?.credible) {
    parts.push(`Credible market comparison is about ${Math.round(row.market.savingsPct)}% under the reference.`);
  } else {
    parts.push('Market-price evidence is too weak to call this a bargain.');
  }
  if (row.commerceNotes?.length) {
    const note = row.commerceNotes.join(', ');
    parts.push(`${note.charAt(0).toUpperCase()}${note.slice(1)}.`);
  }
  return parts.join(' ');
}

export function rankSavvyOpportunities(items, context = {}) {
  const scored = (Array.isArray(items) ? items : []).map((item) => scoreBestMoveListing(item, context));
  return scored
    .filter((row) => row.eligible)
    .sort(compareSavvyRank)
    .map((row, index) => {
      const band = opportunityBand(row);
      return {
        ...row,
        rank: index + 1,
        confidenceBand: band.id,
        bandLabel: band.label,
      };
    });
}

export function filterSavvyOpportunities(rows, filter, liveTick = 0) {
  const list = Array.isArray(rows) ? rows : [];
  if (filter === 'auctions') {
    return list.filter((row) => listingPurchaseFormats(row.item).isAuction);
  }
  if (filter === 'buy_now') {
    return list.filter((row) => listingPurchaseFormats(row.item).isBuyNow);
  }
  if (filter === 'ending_soon') {
    return list.filter((row) => {
      if (!listingPurchaseFormats(row.item).isAuction) return false;
      const secondsRaw = Number(row.item?.secondsRemaining);
      if (!Number.isFinite(secondsRaw)) return false;
      const seconds = Math.max(0, secondsRaw - (Number(liveTick) || 0));
      return seconds > 0 && seconds <= 6 * 60 * 60;
    });
  }
  if (filter === 'lowest_competition') {
    return list.filter((row) => {
      const raw = row.item?.bidCount;
      const bids = Number(raw);
      return raw != null && raw !== '' && Number.isFinite(bids) && bids <= 8;
    });
  }
  if (filter === 'best_value') {
    return list.filter((row) => row.marketCredible && Number(row.savings) > 0);
  }
  return list;
}

function withRecommendationSlot(selection, emptyMessage) {
  const row = (selection.ordered || []).find(
    (candidate) =>
      candidate.genuine &&
      isBestMoveDisplayable(candidate.item, { requireTrust: true, log: false })
  );
  if (!row) {
    return {
      ...selection,
      qualifying: false,
      row: null,
      item: null,
      emptyMessage,
    };
  }
  return {
    ...selection,
    qualifying: true,
    row,
    item: row.item,
    score: row.score,
    savings: row.savings,
    savingsPct: row.savingsPct,
    marketCredible: Boolean(row.marketCredible),
    reason: buildSelectionReason(row, { isFallback: false }),
    emptyMessage: '',
  };
}

export function selectDualBestMoves(items, context = {}) {
  const triple = selectTripleBestMoves(items, context);
  return { auction: triple.auction, buyNow: triple.buyNow };
}

function withResellSlot(items, context = {}) {
  const scored = (Array.isArray(items) ? items : [])
    .map((item) => {
      const relevance = assessListingRelevance(item, context);
      if (!relevance.eligible) return null;
      const resell = scoreResellOpportunity(item, context);
      if (!resell.qualifying) return null;
      const move = scoreBestMoveListing(item, context);
      if (move.risky || !isBestMoveDisplayable(item, { requireTrust: true, log: false })) return null;
      return { item, resell, move };
    })
    .filter(Boolean)
    .sort(
      (a, b) =>
        b.resell.score - a.resell.score ||
        (b.resell.estimatedRoiPercent || 0) - (a.resell.estimatedRoiPercent || 0) ||
        (b.move.score || 0) - (a.move.score || 0)
    );

  const row = scored[0];
  if (!row) {
    return {
      qualifying: false,
      row: null,
      item: null,
      emptyMessage: NO_RESELL_OPPORTUNITY_MESSAGE,
    };
  }
  const profit = Math.round(row.resell.estimatedNetProfit || 0);
  const roi = Math.round(row.resell.estimatedRoiPercent || 0);
  return {
    qualifying: true,
    row: row.move,
    item: row.item,
    score: row.resell.score,
    estimatedNetProfit: row.resell.estimatedNetProfit,
    estimatedRoiPercent: row.resell.estimatedRoiPercent,
    evidenceConfidence: row.resell.evidenceConfidence,
    flip: row.resell.flip,
    reason: `Best Resell Opportunity: about $${profit.toLocaleString('en-US')} estimated net profit at ~${roi}% ROI (coupon-adjusted acquisition when available; not guaranteed).`,
    emptyMessage: '',
  };
}

export function selectTripleBestMoves(items, context = {}) {
  const list = Array.isArray(items) ? items : [];
  const auctions = [];
  const buyNows = [];
  list.forEach((item) => {
    const format = listingPurchaseFormats(item);
    if (format.isAuction) auctions.push(item);
    if (format.isBuyNow) buyNows.push(item);
  });
  return {
    auction: withRecommendationSlot(selectBestMove(auctions, context), NO_QUALIFYING_AUCTION_MESSAGE),
    buyNow: withRecommendationSlot(selectBestMove(buyNows, context), NO_QUALIFYING_BUY_NOW_MESSAGE),
    resell: withResellSlot(list, context),
  };
}
