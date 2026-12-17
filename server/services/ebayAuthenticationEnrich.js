/**
 * Bounded getItem enrichment for Authenticity Guarantee on search results.
 * Browse item_summary/search often omits qualifiedPrograms; getItem can confirm eligibility.
 */
const { ebayBrowseGet } = require('./ebayBrowseClient');
const { applyItemDetailAuthenticity } = require('./ebayAuthenticityGuarantee');
const { isProduction } = require('../config/envValidation');

const DEFAULT_MAX = isProduction() ? 6 : 10;

function clampEnrichMax(raw) {
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 0) return DEFAULT_MAX;
  return Math.min(isProduction() ? 8 : 12, Math.floor(n));
}

function needsAuthenticationEnrich(item) {
  if (!item || item.isSynthetic) return false;
  if (item.authenticationStatus === 'CONFIRMED_ELIGIBLE') return false;
  if (item.authenticityGuaranteeStatus === 'eligible') return false;
  return true;
}

/**
 * @param {object[]} items Normalized listings (mutated in place)
 * @param {{ max?: number, delayMs?: number }} [options]
 */
async function enrichAuthenticationFromItemDetail(items, options = {}) {
  const list = Array.isArray(items) ? items : [];
  const max = clampEnrichMax(options.max ?? process.env.EBAY_AUTH_ENRICH_MAX);
  if (max === 0) return { enriched: 0, attempted: 0, upgraded: 0 };

  const candidates = list.filter(needsAuthenticationEnrich).slice(0, max);
  let enriched = 0;
  let upgraded = 0;
  const delayMs = Number(options.delayMs) || 350;

  for (const item of candidates) {
    const itemId = String(item.itemId || item.id || '').trim();
    if (!itemId) continue;
    try {
      if (enriched > 0 && delayMs > 0) {
        await new Promise((r) => setTimeout(r, delayMs));
      }
      const detail = await ebayBrowseGet(`item/${encodeURIComponent(itemId)}`);
      const before = item.authenticityGuaranteeStatus;
      applyItemDetailAuthenticity(item, detail);
      item.authenticationStatus =
        item.authenticityGuaranteeStatus === 'eligible'
          ? 'CONFIRMED_ELIGIBLE'
          : item.authenticityGuaranteeStatus === 'ineligible'
            ? 'NOT_ELIGIBLE'
            : 'NOT_CONFIRMED';
      if (detail.primaryCategoryId || detail.categoryPath) {
        item.browseAuthEvidence = {
          ...(item.browseAuthEvidence || {}),
          itemDetailFetched: true,
        };
      }
      enriched += 1;
      if (before !== 'eligible' && item.authenticityGuaranteeStatus === 'eligible') {
        upgraded += 1;
      }
    } catch (err) {
      item.authenticationEnrichError = String(err.code || err.message || 'enrich_failed').slice(0, 80);
    }
  }

  return { enriched, attempted: candidates.length, upgraded };
}

module.exports = {
  enrichAuthenticationFromItemDetail,
  needsAuthenticationEnrich,
  clampEnrichMax,
};