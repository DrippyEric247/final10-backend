import { HUNT_CATEGORIES, buildHuntSearch, huntCategoryById } from './huntCatalog';

/** Leaf categories Browse has accepted for these hunts. Broad apparel and sneakers stay unscoped. */
const SAFE_CATEGORY_IDS = new Set(['31387', '139971']);

const INFERENCE = [
  ['sneakers', /sneaker|jordan|dunk|yeezy|\bshoes?\b|trainer/i],
  ['fashion', /cloth|hoodie|jacket|\bshirts?\b|jeans|apparel|dress/i],
  ['watches', /watch|rolex|omega|seiko/i],
  ['gaming', /\bps5\b|playstation|\bxbox\b|nintendo|console/i],
  ['pc-builds', /\brtx\b|\bgpu\b|graphics card|geforce|ryzen|motherboard/i],
  ['bmw-parts', /\bbmw\b|\bb58\b|\be60\b/i],
  ['cameras', /camera|\blens\b|mirrorless/i],
  ['audio', /headphone|speaker|airpod|turntable/i],
  ['luxury', /louis vuitton|gucci|herm[eè]s|handbag/i],
  ['collectibles', /pokemon|funko|comic|trading card/i],
  ['home-tech', /\btv\b|laptop|\bipad\b|appliance/i],
];

const QUESTION_PRIORITY = [
  'size',
  'brand',
  'make',
  'model',
  'consoleModel',
  'conditionPref',
  'compatibility',
  'clothingType',
  'storage',
  'color',
  'colorway',
];

export const HUNT_INTENTS = Object.freeze([
  { id: 'personal', label: 'Personal use' },
  { id: 'reselling', label: 'Reselling' },
  { id: 'collecting', label: 'Collecting or holding' },
  { id: 'restoration', label: 'Restoration and reselling' },
  { id: 'browsing', label: 'General browsing' },
]);

export function inferHuntCategory(query) {
  const text = String(query || '');
  for (const [id, pattern] of INFERENCE) {
    if (pattern.test(text)) return huntCategoryById(id);
  }
  return null;
}

export function huntQuestionsFor(category, limit = 3) {
  if (!category) return [];
  const fields = Array.isArray(category.fields) ? category.fields : [];
  const picked = [];
  for (const id of QUESTION_PRIORITY) {
    const field = fields.find((row) => row.id === id);
    if (!field || picked.some((row) => row.id === field.id)) continue;
    picked.push(field);
    if (picked.length >= limit) break;
  }
  return picked;
}

export function categoryShortcutLabel(category) {
  return String(category?.title || '').replace(/^Live Preview\s+/i, '').trim();
}

/** Keep only filters that belong to the hunt being launched. */
export function selectionsForHunt(category, selections = {}) {
  const next = {
    minPrice: String(selections.minPrice || '').trim(),
    maxPrice: String(selections.maxPrice || '').trim(),
    conditionIds: String(selections.conditionIds || '').trim(),
  };
  if (!category) return next;
  for (const field of category.fields || []) {
    if (selections[field.id] != null && selections[field.id] !== '') next[field.id] = selections[field.id];
  }
  return next;
}

export function composeSavvyHunt(typed, category, selections = {}) {
  const base = String(typed || '').replace(/\s+/g, ' ').trim();
  const scoped = selectionsForHunt(category, selections);
  if (category) {
    const built = buildHuntSearch(
      { ...category, browseQuery: base || category.browseQuery },
      scoped
    );
    return {
      ...built,
      categoryId: SAFE_CATEGORY_IDS.has(String(built.categoryId || '')) ? String(built.categoryId) : '',
    };
  }
  return {
    q: base,
    categoryId: '',
    minPrice: scoped.minPrice,
    maxPrice: scoped.maxPrice,
    conditionIds: scoped.conditionIds,
    aspectFilter: '',
    browseAll: false,
    normalizedBrand: '',
    normalizedModel: '',
  };
}

/**
 * Launch a hunt from the typed words and the filters chosen for this hunt.
 * A category inferred from the new query wins over a leftover category id.
 */
export function resolveHuntLaunch(typed, openHuntId, selections = {}) {
  const inferred = inferHuntCategory(typed);
  const explicit = openHuntId ? huntCategoryById(openHuntId) : null;
  const chosen = inferred && explicit && inferred.id !== explicit.id
    ? inferred
    : (inferred || explicit || null);
  return composeSavvyHunt(typed, chosen, selections);
}

/** Parameters actually sent to `/ebay/search` for a composed hunt. */
export function ebaySearchParamsFromHunt(query, constraints = {}, extras = {}) {
  const params = {
    q: String(query || '').trim() || undefined,
    listingMode: extras.listingMode || 'buy_now',
    limit: extras.limit || 30,
  };
  if (constraints.categoryId) params.categoryId = constraints.categoryId;
  if (constraints.minPrice) params.minPrice = constraints.minPrice;
  if (constraints.maxPrice) params.maxPrice = constraints.maxPrice;
  if (constraints.conditionIds) params.conditionIds = constraints.conditionIds;
  if (constraints.aspectFilter) params.aspectFilter = constraints.aspectFilter;
  if (constraints.normalizedBrand) params.huntBrand = constraints.normalizedBrand;
  if (constraints.normalizedModel) params.huntModel = constraints.normalizedModel;
  if (extras.buyerProtectionMode) params.buyerProtectionMode = extras.buyerProtectionMode;
  if (extras.offset) params.offset = extras.offset;
  return params;
}

export { HUNT_CATEGORIES };
