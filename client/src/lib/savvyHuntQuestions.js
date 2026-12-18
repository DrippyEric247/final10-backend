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

export function composeSavvyHunt(typed, category, selections = {}) {
  const base = String(typed || '').replace(/\s+/g, ' ').trim();
  if (category) {
    const built = buildHuntSearch(
      { ...category, browseQuery: base || category.browseQuery },
      selections
    );
    return {
      ...built,
      categoryId: SAFE_CATEGORY_IDS.has(String(built.categoryId || '')) ? String(built.categoryId) : '',
    };
  }
  const extra = [selections.brand, selections.model, selections.size, selections.conditionPref]
    .map((value) => String(value || '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  return {
    q: [base, ...extra].join(' ').replace(/\s+/g, ' ').trim(),
    categoryId: '',
    minPrice: String(selections.minPrice || '').trim(),
    maxPrice: String(selections.maxPrice || '').trim(),
    conditionIds: String(selections.conditionIds || '').trim(),
    aspectFilter: '',
    browseAll: false,
    normalizedBrand: String(selections.brand || '').trim(),
    normalizedModel: String(selections.model || '').trim(),
  };
}

export { HUNT_CATEGORIES };
