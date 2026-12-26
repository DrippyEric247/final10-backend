/**
 * Savvy Scout Search Intelligence V1.
 * Normalizes discovery language while keeping requested models, sizes,
 * conditions, budgets, and authenticity strict.
 */

const BRAND_ALIASES = Object.freeze({
  jordans: 'jordan',
  'air jordan': 'jordan',
  'air jordans': 'jordan',
  yeezys: 'yeezy',
  dunks: 'dunk',
  nikes: 'nike',
  adidas: 'adidas',
});

const PRODUCT_ABBREVIATIONS = Object.freeze({
  ps5: ['playstation', '5'],
  ps4: ['playstation', '4'],
  ps3: ['playstation', '3'],
  aj1: ['jordan', '1'],
  aj3: ['jordan', '3'],
  aj4: ['jordan', '4'],
  aj11: ['jordan', '11'],
  af1: ['air', 'force', '1'],
  mba: ['macbook', 'air'],
  mbp: ['macbook', 'pro'],
});

const CONDITION_ALIASES = Object.freeze({
  new: ['new', 'brand new', 'new with tags', 'nwt'],
  'like-new': ['like new', 'like-new', 'open box', 'open-box'],
  good: ['good', 'used', 'pre owned', 'preowned', 'pre-owned'],
  fair: ['fair'],
  poor: ['poor', 'for parts', 'damaged'],
});

const AUTHENTICITY_REQUESTS = Object.freeze([
  'authentic',
  'authenticity',
  'authenticated',
  'verified authentic',
]);

function normalizeSearchText(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenizeSearchText(value) {
  const normalized = normalizeSearchText(value);
  return normalized ? normalized.split(' ') : [];
}

function compactModel(value) {
  return normalizeSearchText(value).replace(/\s+/g, '');
}

function singularizeToken(token) {
  const raw = String(token || '');
  if (!raw || /\d/.test(raw)) return raw;
  if (BRAND_ALIASES[raw]) return BRAND_ALIASES[raw];
  if (raw.endsWith('ies') && raw.length > 4) return `${raw.slice(0, -3)}y`;
  if (raw.length >= 5 && raw.endsWith('s') && !raw.endsWith('ss') && BRAND_ALIASES[raw.slice(0, -1)]) {
    return raw.slice(0, -1);
  }
  return raw;
}

function canonicalBrandToken(token) {
  const singular = singularizeToken(token);
  return BRAND_ALIASES[token] || BRAND_ALIASES[singular] || singular;
}

function isModelToken(token) {
  return /\d/.test(String(token || ''));
}

function listingIdentityText(auction = {}) {
  return [
    auction.title,
    auction.brand,
    auction.model,
    auction.marketplaceCondition,
    auction.condition,
    auction.size,
    auction.itemSize,
  ]
    .filter(Boolean)
    .join(' ');
}

function listingTokens(auction) {
  const tokens = tokenizeSearchText(listingIdentityText(auction)).map((token) => canonicalBrandToken(token));
  const compact = compactModel(listingIdentityText(auction));
  return { tokens, compact, normalized: normalizeSearchText(listingIdentityText(auction)) };
}

function expandKeyword(keyword) {
  const normalized = normalizeSearchText(keyword);
  if (!normalized) return [];
  if (PRODUCT_ABBREVIATIONS[normalized]) return PRODUCT_ABBREVIATIONS[normalized].slice();
  if (PRODUCT_ABBREVIATIONS[compactModel(normalized)]) {
    return PRODUCT_ABBREVIATIONS[compactModel(normalized)].slice();
  }
  const parts = normalized.split(' ').filter(Boolean);
  if (parts.length > 1) {
    return parts.flatMap((part) => expandKeyword(part));
  }
  const canonical = canonicalBrandToken(normalized);
  return [canonical];
}

function tokenMatches(listing, token, auction = {}) {
  if (!token) return false;
  if (isModelToken(token)) {
    const listingSize = extractListingSize(auction);
    const occurrences = listing.tokens.filter((row) => row === token).length;
    if (listingSize && listingSize === token && occurrences <= 1) return false;
    if (occurrences > 0) return true;
    const compact = compactModel(token);
    return compact.length >= 4 && listing.compact.includes(compact);
  }
  if (listing.tokens.includes(token)) return true;
  return listing.tokens.includes(canonicalBrandToken(token));
}

function keywordMatchesListing(keyword, listing, auction = {}) {
  const expanded = expandKeyword(keyword);
  if (!expanded.length) return false;
  return expanded.every((token) => tokenMatches(listing, token, auction));
}

function extractRequestedSize(alert = {}) {
  const contextSize = alert.context?.size ?? alert.context?.requestedSize;
  if (contextSize != null && String(contextSize).trim()) {
    return normalizeSearchText(contextSize);
  }
  const keywords = Array.isArray(alert.keywords) ? alert.keywords.map(String) : [];
  for (let i = 0; i < keywords.length; i += 1) {
    const current = normalizeSearchText(keywords[i]);
    if ((current === 'size' || current === 'sz') && keywords[i + 1]) {
      return normalizeSearchText(keywords[i + 1]);
    }
    const inline = current.match(/^(?:size|sz)\s*([0-9]+(?:\.[0-9]+)?)$/);
    if (inline) return inline[1];
  }
  return '';
}

function extractListingSize(auction = {}) {
  const direct = auction.size ?? auction.itemSize ?? auction.context?.size;
  if (direct != null && String(direct).trim()) return normalizeSearchText(direct);
  const text = normalizeSearchText(listingIdentityText(auction));
  const match = text.match(/\b(?:size|sz)\s*([0-9]+(?:\.[0-9]+)?)\b/);
  return match ? match[1] : '';
}

function extractRequestedCondition(alert = {}) {
  const raw = alert.context?.condition ?? alert.context?.requestedCondition;
  return raw ? normalizeSearchText(raw) : '';
}

function listingConditionTokens(auction = {}) {
  return tokenizeSearchText(
    [auction.marketplaceCondition, auction.condition, auction.title].filter(Boolean).join(' ')
  );
}

function conditionMatches(requested, auction) {
  if (!requested) return true;
  const aliases = CONDITION_ALIASES[requested] || [requested];
  const listing = listingConditionTokens(auction).join(' ');
  return aliases.some((alias) => listing.includes(normalizeSearchText(alias)));
}

function authenticityRequested(alert = {}) {
  if (alert.context?.requireAuthentic === true || alert.context?.authenticityRequired === true) {
    return true;
  }
  const keywords = (alert.keywords || []).map((k) => normalizeSearchText(k));
  return keywords.some((keyword) => AUTHENTICITY_REQUESTS.includes(keyword));
}

function listingLooksAuthentic(auction = {}) {
  const status = normalizeSearchText(
    auction.authenticityGuaranteeStatus || auction.authenticityStatus || ''
  );
  if (['verified', 'authentic', 'confirmed', 'eligible'].includes(status)) return true;
  if (auction.authenticityVerified === true) return true;
  const programs = auction.qualifiedPrograms || auction.browseAuthEvidence?.qualifiedPrograms;
  if (Array.isArray(programs) && programs.some((row) => /authentic/i.test(String(row)))) return true;
  return /\bauthentic/.test(normalizeSearchText(auction.title));
}

function identifyProductContext(keywords = []) {
  const expanded = (Array.isArray(keywords) ? keywords : []).flatMap(expandKeyword);
  const set = new Set(expanded);
  if (set.has('jordan')) return { family: 'jordan', required: ['jordan'] };
  if (set.has('playstation') || set.has('ps5') || set.has('ps4')) {
    return { family: 'playstation', required: ['playstation'] };
  }
  if (set.has('iphone')) return { family: 'iphone', required: ['iphone'] };
  if (set.has('yeezy')) return { family: 'yeezy', required: ['yeezy'] };
  return { family: null, required: [] };
}

const NON_FOOTWEAR_TOKENS = Object.freeze([
  'hoodie',
  'shirt',
  'tee',
  'labubu',
  'figure',
  'poster',
  'hat',
  'cap',
]);

function listingNegatesRequiredProduct(listing, requiredTokens = []) {
  const text = listing.normalized || '';
  return requiredTokens.some((token) => {
    const safe = String(token || '').replace(/[^a-z0-9]/g, '');
    if (!safe) return false;
    return new RegExp(`\\bnot\\s+(?:a\\s+|an\\s+)?${safe}\\b`).test(text);
  });
}

function listingLooksLikePackagingOnly(auction = {}) {
  const text = normalizeSearchText(auction.title);
  if (!text || /\bno box\b/.test(text)) return false;
  if (/\b(?:box only|empty box|replacement box)\b/.test(text)) return true;
  const hasWearableSize = /\b(?:size|sz)\s*[0-9]/.test(text) || /\b[0-9]+(?:\.[0-9]+)?y\b/.test(text);
  return /\bbox\b/.test(text) && !hasWearableSize;
}

function listingConflictsWithFamily(family, listing) {
  if (family !== 'jordan' && family !== 'yeezy') return false;
  return NON_FOOTWEAR_TOKENS.some((token) => listing.tokens.includes(token));
}

function missingAlertKeywords(alert, auction) {
  const listing = listingTokens(auction);
  const keywords = Array.isArray(alert?.keywords) ? alert.keywords : [];
  const missing = [];
  for (const keyword of keywords) {
    if (!keywordMatchesListing(keyword, listing, auction)) missing.push(String(keyword));
  }
  const context = identifyProductContext(keywords);
  for (const required of context.required) {
    if (!tokenMatches(listing, required, auction) && !missing.includes(required)) {
      missing.push(required);
    }
  }
  return missing;
}

function explainSearchIntelligenceMismatch(alert, auction) {
  if (!alert || !auction) return 'inactive_or_no_auction';
  const keywords = Array.isArray(alert.keywords) ? alert.keywords.filter(Boolean) : [];
  if (!keywords.length) return 'no_keywords';

  const missing = missingAlertKeywords(alert, auction);
  if (missing.length) return `keyword_miss:${missing.join(',')}`;

  const listing = listingTokens(auction);
  const context = identifyProductContext(keywords);
  if (listingNegatesRequiredProduct(listing, context.required.concat(keywords.map((k) => canonicalBrandToken(normalizeSearchText(k)))))) {
    return 'negated_product';
  }
  if (listingConflictsWithFamily(context.family, listing) || listingLooksLikePackagingOnly(auction)) {
    return 'product_context_mismatch';
  }

  const requestedSize = extractRequestedSize(alert);
  if (requestedSize) {
    const listingSize = extractListingSize(auction);
    if (!listingSize || listingSize !== requestedSize) return 'size_mismatch';
  }

  const requestedCondition = extractRequestedCondition(alert);
  if (requestedCondition && !conditionMatches(requestedCondition, auction)) {
    return 'condition_mismatch';
  }

  if (authenticityRequested(alert) && !listingLooksAuthentic(auction)) {
    return 'authenticity_mismatch';
  }

  return null;
}

function alertMatchesListing(alert, auction) {
  return explainSearchIntelligenceMismatch(alert, auction) == null;
}

function buildDiscoveryQuery(keywords = []) {
  const expanded = [];
  const seen = new Set();
  for (const keyword of Array.isArray(keywords) ? keywords : []) {
    for (const token of expandKeyword(keyword)) {
      if (seen.has(token)) continue;
      seen.add(token);
      expanded.push(token);
    }
  }
  return expanded.join(' ');
}

module.exports = {
  BRAND_ALIASES,
  PRODUCT_ABBREVIATIONS,
  normalizeSearchText,
  tokenizeSearchText,
  singularizeToken,
  expandKeyword,
  identifyProductContext,
  missingAlertKeywords,
  explainSearchIntelligenceMismatch,
  alertMatchesListing,
  buildDiscoveryQuery,
  extractRequestedSize,
  extractListingSize,
};
