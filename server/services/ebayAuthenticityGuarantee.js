/**
 * Listing-level eBay Authenticity Guarantee.
 * Eligibility is copied from Browse fields only. Category, title, seller,
 * AUTHENTICITY_VERIFICATION, and EBAY_PLUS never count as this program.
 */

const AUTHENTICITY_GUARANTEE = 'AUTHENTICITY_GUARANTEE';
const STATUSES = new Set(['eligible', 'ineligible', 'unknown']);

function copyQualifiedPrograms(raw) {
  if (!Array.isArray(raw)) return null;
  const programs = [];
  for (const entry of raw) {
    if (entry == null) continue;
    const token = String(entry).trim();
    if (!token) continue;
    programs.push(token);
  }
  return programs;
}

function hasAuthenticityGuaranteeObject(item) {
  const container = item?.authenticityGuarantee;
  return container != null && typeof container === 'object' && !Array.isArray(container);
}

function isGroupedSearchSummary(item) {
  if (!item || typeof item !== 'object') return false;
  const href = typeof item.itemGroupHref === 'string' ? item.itemGroupHref.trim() : '';
  const type = typeof item.itemGroupType === 'string' ? item.itemGroupType.trim() : '';
  return Boolean(href || type);
}

function includesAuthenticityGuarantee(programs) {
  if (!Array.isArray(programs)) return false;
  return programs.some((token) => String(token).toUpperCase() === AUTHENTICITY_GUARANTEE);
}

/**
 * @param {object} item Raw Browse item summary or getItem payload
 * @param {{ itemLevel?: boolean }} [options]
 * itemLevel is for getItem. A grouped search summary stays unknown until
 * that item-level response confirms the listing.
 */
function resolveAuthenticityGuarantee(item, options = {}) {
  const source = item && typeof item === 'object' ? item : {};
  const qualifiedPrograms = copyQualifiedPrograms(source.qualifiedPrograms);
  const itemLevel = options.itemLevel === true;

  if (hasAuthenticityGuaranteeObject(source)) {
    return { qualifiedPrograms, authenticityGuaranteeStatus: 'eligible' };
  }

  if (!itemLevel && isGroupedSearchSummary(source)) {
    return { qualifiedPrograms, authenticityGuaranteeStatus: 'unknown' };
  }

  if (!qualifiedPrograms || qualifiedPrograms.length === 0) {
    return { qualifiedPrograms, authenticityGuaranteeStatus: 'unknown' };
  }

  return {
    qualifiedPrograms,
    authenticityGuaranteeStatus: includesAuthenticityGuarantee(qualifiedPrograms)
      ? 'eligible'
      : 'ineligible',
  };
}

function publicAuthenticityFields(item) {
  const status = item?.authenticityGuaranteeStatus;
  return {
    qualifiedPrograms: Array.isArray(item?.qualifiedPrograms) ? item.qualifiedPrograms : null,
    authenticityGuaranteeStatus: STATUSES.has(status) ? status : 'unknown',
  };
}

function stampUnknownAuthenticity(item) {
  if (!item || typeof item !== 'object') return item;
  if (STATUSES.has(item.authenticityGuaranteeStatus)) return item;
  return {
    ...item,
    qualifiedPrograms: Array.isArray(item.qualifiedPrograms) ? item.qualifiedPrograms : null,
    authenticityGuaranteeStatus: 'unknown',
  };
}

function stampUnknownAuthenticityList(items) {
  if (!Array.isArray(items)) return [];
  return items.map(stampUnknownAuthenticity);
}

function applyItemDetailAuthenticity(target, rawBrowseItem) {
  const resolved = resolveAuthenticityGuarantee(rawBrowseItem, { itemLevel: true });
  if (target && typeof target === 'object') {
    target.qualifiedPrograms = resolved.qualifiedPrograms;
    target.authenticityGuaranteeStatus = resolved.authenticityGuaranteeStatus;
  }
  return target;
}

module.exports = {
  AUTHENTICITY_GUARANTEE,
  resolveAuthenticityGuarantee,
  publicAuthenticityFields,
  stampUnknownAuthenticity,
  stampUnknownAuthenticityList,
  applyItemDetailAuthenticity,
};
