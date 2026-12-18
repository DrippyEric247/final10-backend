/**
 * Customize Your Hunt — optional category filters.
 * Curated choices become search keywords. eBay aspect filters are attached
 * only for values the taxonomy API actually returned (see buildHuntSearch).
 */

export const HUNT_CONDITIONS = Object.freeze([
  { id: '', label: 'Any condition' },
  { id: '1000', label: 'New' },
  { id: '3000', label: 'Used' },
  { id: '7000', label: 'For parts or not working' },
]);

const SNEAKER_MODELS = {
  Jordan: ['1', '3', '4', '5', '6', '11', '12', '13'],
  Nike: ['Dunk', 'Air Force 1', 'Air Max 90', 'Air Max 1'],
  Adidas: ['Samba', 'Gazelle', 'Ultraboost', 'Forum'],
  'New Balance': ['550', '990', '2002R', '9060'],
  Yeezy: ['350', '700', '500', 'Slide'],
};

const WATCH_COLLECTIONS = {
  Rolex: ['Submariner', 'Datejust', 'Daytona', 'GMT-Master'],
  Omega: ['Speedmaster', 'Seamaster', 'Constellation'],
  Seiko: ['Prospex', 'Presage', '5 Sports'],
  Tudor: ['Black Bay', 'Pelagos', 'Royal'],
  Casio: ['G-Shock', 'Oceanus'],
};

const AUTO_MODELS = {
  BMW: ['3 Series', '5 Series', 'M3', 'M5', 'X3', 'X5'],
  Toyota: ['Camry', 'Corolla', 'Supra', 'Tacoma'],
  Honda: ['Civic', 'Accord', 'CR-V'],
  Ford: ['Mustang', 'F-150', 'Focus'],
  Chevrolet: ['Camaro', 'Silverado', 'Corvette'],
};

const AUTO_CHASSIS = {
  BMW: ['E36', 'E46', 'E60', 'E90', 'F30', 'G20', 'G80'],
  Toyota: ['A90', 'JZA80'],
  Honda: ['EK', 'EG', 'FK8'],
  Ford: ['S550', 'S197'],
  Chevrolet: ['C6', 'C7', 'C8'],
};

const GAMING_MODELS = {
  PlayStation: ['PS5', 'PS5 Slim', 'PS4', 'PS4 Pro'],
  Xbox: ['Series X', 'Series S', 'Xbox One'],
  Nintendo: ['Switch', 'Switch OLED', 'Switch Lite'],
  PC: ['Gaming PC', 'Handheld'],
};

const GPU_MODELS = {
  NVIDIA: ['RTX 4060', 'RTX 4070', 'RTX 4080', 'RTX 4090'],
  AMD: ['RX 7700 XT', 'RX 7800 XT', 'RX 7900 XTX'],
};

const CPU_MODELS = {
  Intel: ['i5-13600K', 'i7-13700K', 'i9-14900K'],
  AMD: ['Ryzen 5 7600', 'Ryzen 7 7800X3D', 'Ryzen 9 7950X'],
};

function selectField(id, label, options, extra = {}) {
  return { id, label, type: 'select', options, ...extra };
}

const HUNT_CATEGORY_SOURCE = Object.freeze([
  {
    id: 'sneakers',
    title: 'Live Preview Sneakers',
    preview: 'Jordan dunk sneaker lot',
    browseQuery: 'sneakers',
    ebayCategoryId: '15709',
    loadingLine: 'Scanning sneaker lane...',
    fields: [
      selectField('brand', 'Brand', Object.keys(SNEAKER_MODELS), { aspectName: 'Brand' }),
      selectField('model', 'Model', [], { dependsOn: 'brand', optionsByParent: SNEAKER_MODELS }),
      selectField('size', 'Size', ['7', '8', '9', '10', '11', '12', '13']),
      selectField('sizingSystem', 'Sizing system', ['US Men', 'US Women', 'EU', 'UK']),
      selectField('colorway', 'Colorway', ['Black', 'White', 'Grey', 'Red', 'Blue'], { aspectName: 'Color' }),
      selectField('conditionPref', 'Condition keyword', ['New', 'Used', 'Deadstock']),
      selectField('authentication', 'Authentication preference', ['Authenticity Guarantee']),
    ],
  },
  {
    id: 'fashion',
    title: 'Live Preview Fashion',
    preview: 'vintage jacket archive',
    browseQuery: 'clothing',
    ebayCategoryId: '1059',
    loadingLine: 'Striking fashion lane...',
    fields: [
      selectField('brand', 'Brand', ['Nike', 'Supreme', 'Adidas', 'Carhartt', "Levi's", 'Polo Ralph Lauren'], { aspectName: 'Brand' }),
      { id: 'model', label: 'Model', type: 'text', placeholder: 'Optional model' },
      selectField('clothingType', 'Clothing type', ['Hoodie', 'Jacket', 'Jeans', 'Shirt', 'Pants']),
      selectField('size', 'Size', ['XS', 'S', 'M', 'L', 'XL', 'XXL']),
      selectField('fit', 'Fit', ['Regular', 'Slim', 'Relaxed', 'Oversized']),
      selectField('color', 'Color', ['Black', 'White', 'Blue', 'Grey', 'Brown'], { aspectName: 'Color' }),
      selectField('conditionPref', 'Condition keyword', ['New', 'Used', 'Vintage']),
    ],
  },
  {
    id: 'watches',
    title: 'Live Preview Watches',
    preview: 'rolex omega seiko deal',
    browseQuery: 'watches',
    ebayCategoryId: '31387',
    loadingLine: 'Scanning watch lane...',
    fields: [
      selectField('brand', 'Brand', Object.keys(WATCH_COLLECTIONS), { aspectName: 'Brand' }),
      selectField('collection', 'Collection', [], { dependsOn: 'brand', optionsByParent: WATCH_COLLECTIONS }),
      { id: 'model', label: 'Model', type: 'text', placeholder: 'Optional model' },
      { id: 'reference', label: 'Reference number', type: 'text', placeholder: 'Optional reference' },
      selectField('caseSize', 'Case size', ['36mm', '40mm', '41mm', '42mm']),
      selectField('conditionPref', 'Condition keyword', ['New', 'Used', 'Unpolished']),
      selectField('boxPapers', 'Box and papers', ['Box and papers', 'Box only', 'Papers only']),
    ],
  },
  {
    id: 'gaming',
    title: 'Live Preview Gaming',
    preview: 'rtx ps5 xbox bundle',
    browseQuery: 'gaming console',
    ebayCategoryId: '139973',
    loadingLine: 'Launching gaming hunt...',
    fields: [
      selectField('brand', 'Brand', ['Sony', 'Microsoft', 'Nintendo'], { aspectName: 'Brand' }),
      selectField('platform', 'Platform', Object.keys(GAMING_MODELS), { aspectName: 'Platform' }),
      selectField('consoleModel', 'Console model', [], { dependsOn: 'platform', optionsByParent: GAMING_MODELS }),
      selectField('storage', 'Storage', ['512GB', '1TB', '2TB']),
      selectField('accessories', 'Accessories', ['Controller', 'Headset', 'Extra controller']),
      selectField('bundles', 'Bundle', ['Console only', 'With games', 'With extra controller']),
      selectField('conditionPref', 'Condition keyword', ['New', 'Used', 'Refurbished']),
    ],
  },
  {
    id: 'pc-builds',
    title: 'Live Preview PC Builds',
    preview: 'gpu cpu motherboard combo',
    browseQuery: 'pc parts',
    ebayCategoryId: '175673',
    loadingLine: 'Targeting PC parts lane...',
    fields: [
      selectField('component', 'Component type', ['GPU', 'CPU', 'Motherboard', 'RAM', 'SSD']),
      selectField('brand', 'Brand', [], {
        dependsOn: 'component',
        optionsByParent: {
          GPU: Object.keys(GPU_MODELS),
          CPU: Object.keys(CPU_MODELS),
          Motherboard: ['ASUS', 'MSI', 'Gigabyte'],
          RAM: ['Corsair', 'G.Skill', 'Kingston'],
          SSD: ['Samsung', 'Western Digital', 'Crucial'],
        },
        aspectName: 'Brand',
      }),
      selectField('model', 'Model', [], {
        dependsOn: 'brand',
        optionsByParent: { ...GPU_MODELS, ...CPU_MODELS },
      }),
      { id: 'specs', label: 'Specifications', type: 'text', placeholder: 'Optional spec, e.g. 32GB DDR5' },
      { id: 'compatibility', label: 'Compatibility', type: 'text', placeholder: 'Optional, e.g. AM5' },
    ],
  },
  {
    id: 'bmw-parts',
    title: 'Live Preview BMW Parts',
    preview: 'bmw m3 e60 m5 parts',
    browseQuery: 'auto parts',
    ebayCategoryId: '6030',
    loadingLine: 'Rolling into auto parts...',
    fields: [
      selectField('make', 'Make', Object.keys(AUTO_MODELS), { aspectName: 'Make' }),
      selectField('model', 'Model', [], { dependsOn: 'make', optionsByParent: AUTO_MODELS }),
      { id: 'year', label: 'Year', type: 'text', placeholder: 'Optional year' },
      selectField('chassis', 'Chassis', [], { dependsOn: 'make', optionsByParent: AUTO_CHASSIS }),
      { id: 'engine', label: 'Engine', type: 'text', placeholder: 'Optional, e.g. B58' },
      selectField('partCategory', 'Part category', ['Engine', 'Suspension', 'Brakes', 'Wheels', 'Interior', 'Exhaust']),
    ],
  },
  {
    id: 'collectibles',
    title: 'Live Preview Collectibles',
    preview: 'pokemon graded card lot',
    browseQuery: 'collectibles',
    ebayCategoryId: '1',
    loadingLine: 'Hunting collectibles...',
    fields: [
      selectField('franchise', 'Franchise', ['Pokemon', 'Marvel', 'Star Wars', 'Sports']),
      selectField('setName', 'Set', [], {
        dependsOn: 'franchise',
        optionsByParent: {
          Pokemon: ['151', 'Evolving Skies', 'Prismatic Evolutions'],
          Marvel: ['Marvel Legends'],
          'Star Wars': ['Black Series', 'Vintage Collection'],
          Sports: ['Prizm', 'Topps Chrome'],
        },
      }),
      { id: 'edition', label: 'Edition', type: 'text', placeholder: 'Optional edition' },
      selectField('graded', 'Graded or ungraded', ['Graded', 'Ungraded']),
      selectField('sealed', 'Sealed or opened', ['Sealed', 'Opened']),
    ],
  },
  {
    id: 'cameras',
    title: 'Live Preview Cameras',
    preview: 'sony canon fuji lens lot',
    browseQuery: 'cameras',
    ebayCategoryId: '31388',
    loadingLine: 'Scanning camera lane...',
    fields: [
      selectField('brand', 'Brand', ['Sony', 'Canon', 'Fujifilm', 'Nikon'], { aspectName: 'Brand' }),
      selectField('model', 'Model', [], {
        dependsOn: 'brand',
        optionsByParent: {
          Sony: ['A7 III', 'A7 IV', 'A6400'],
          Canon: ['R6', 'R5', 'EOS 90D'],
          Fujifilm: ['X-T5', 'X-T4', 'X100V'],
          Nikon: ['Z6', 'Z8', 'D850'],
        },
      }),
      selectField('type', 'Type', ['Camera body', 'Lens', 'Kit']),
      selectField('conditionPref', 'Condition keyword', ['New', 'Used', 'Refurbished']),
    ],
  },
  {
    id: 'audio',
    title: 'Live Preview Audio',
    preview: 'studio monitors audio interface',
    browseQuery: 'audio gear',
    ebayCategoryId: '293',
    loadingLine: 'Tuning audio hunt...',
    fields: [
      selectField('type', 'Type', ['Headphones', 'Studio monitors', 'Audio interface', 'Microphone']),
      selectField('brand', 'Brand', ['Sony', 'Audio-Technica', 'Shure', 'Focusrite', 'Yamaha'], { aspectName: 'Brand' }),
      { id: 'model', label: 'Model', type: 'text', placeholder: 'Optional model' },
      selectField('conditionPref', 'Condition keyword', ['New', 'Used']),
    ],
  },
  {
    id: 'luxury',
    title: 'Live Preview Luxury',
    preview: 'designer bag auth',
    browseQuery: 'luxury fashion',
    ebayCategoryId: '169291',
    loadingLine: 'Opening luxury lane...',
    fields: [
      selectField('brand', 'Brand', ['Louis Vuitton', 'Gucci', 'Chanel', 'Hermes'], { aspectName: 'Brand' }),
      selectField('type', 'Type', ['Handbag', 'Wallet', 'Belt', 'Sunglasses']),
      { id: 'model', label: 'Model or style', type: 'text', placeholder: 'Optional style name' },
      selectField('conditionPref', 'Condition keyword', ['New', 'Pre-owned']),
      selectField('authentication', 'Authentication preference', ['Authenticity Guarantee']),
    ],
  },
  {
    id: 'home-tech',
    title: 'Live Preview Home Tech',
    preview: 'smart home thermostat lot',
    browseQuery: 'smart home',
    ebayCategoryId: '20710',
    loadingLine: 'Scanning home tech...',
    fields: [
      selectField('type', 'Type', ['Thermostat', 'Security camera', 'Smart speaker', 'Robot vacuum']),
      selectField('brand', 'Brand', ['Google', 'Amazon', 'Ring', 'Ecobee', 'iRobot'], { aspectName: 'Brand' }),
      { id: 'model', label: 'Model', type: 'text', placeholder: 'Optional model' },
      selectField('conditionPref', 'Condition keyword', ['New', 'Used']),
    ],
  },
  {
    id: 'random-finds',
    title: 'Live Preview Random Finds',
    preview: 'bulk liquidation mystery lot',
    browseQuery: 'liquidation lot',
    ebayCategoryId: '',
    loadingLine: 'Sweeping random finds...',
    fields: [
      { id: 'brand', label: 'Brand', type: 'text', placeholder: 'Optional brand' },
      { id: 'model', label: 'Model', type: 'text', placeholder: 'Optional model' },
      { id: 'keywords', label: 'Extra keywords', type: 'text', placeholder: 'Optional keywords' },
    ],
  },
]);

/** Aliases collapse wording only. Nike and Jordan stay distinct brands. */
export const BRAND_ALIASES = Object.freeze({
  'air jordan': 'Jordan',
  'air jordans': 'Jordan',
});

function flattenParents(map) {
  return [...new Set(Object.values(map || {}).flat().map((row) => String(row || '').trim()).filter(Boolean))];
}

function withSearchableIdentity(category) {
  return {
    ...category,
    fields: category.fields.map((field) => {
      if (field.id === 'brand' || field.id === 'make') {
        const options = field.options?.length ? field.options : flattenParents(field.optionsByParent);
        return { ...field, type: 'suggest', role: 'brand', options, dependsOn: undefined };
      }
      if (field.id === 'model' || field.id === 'consoleModel') {
        const options = field.options?.length ? field.options : flattenParents(field.optionsByParent);
        return { ...field, type: 'suggest', role: 'model', options, dependsOn: undefined };
      }
      if (field.id === 'collection' || field.id === 'chassis') {
        const options = field.options?.length ? field.options : flattenParents(field.optionsByParent);
        return { ...field, type: 'suggest', options, dependsOn: undefined };
      }
      return field;
    }),
  };
}

export const HUNT_CATEGORIES = Object.freeze(HUNT_CATEGORY_SOURCE.map(withSearchableIdentity));

export function huntCategoryById(id) {
  return HUNT_CATEGORIES.find((row) => row.id === id) || null;
}

export function canonicalBrandName(raw) {
  const text = cleanToken(raw);
  if (!text) return '';
  return BRAND_ALIASES[text.toLowerCase()] || text;
}

export function optionsForField(field, selections = {}) {
  if (!field) return [];
  if (field.dependsOn) {
    const parent = String(selections[field.dependsOn] || '').trim();
    if (!parent) return [];
    return field.optionsByParent?.[parent] || [];
  }
  return field.options || [];
}

function parentSuggestions(field, selections) {
  if (!field?.optionsByParent) return field?.options || [];
  for (const key of ['brand', 'make', 'platform', 'component']) {
    const typed = cleanToken(selections[key]).toLowerCase();
    if (!typed) continue;
    const found = Object.keys(field.optionsByParent).find((name) => name.toLowerCase() === typed);
    if (found) return field.optionsByParent[found];
  }
  return flattenParents(field.optionsByParent);
}

/** Suggestions only. A typed value is always accepted, even when it is not in this list. */
export function suggestionsForField(field, selections = {}, liveValues = []) {
  const live = Array.isArray(liveValues) ? liveValues : [];
  const popular = parentSuggestions(field, selections);
  const seen = new Set();
  const out = [];
  for (const row of [...live, ...popular]) {
    const label = cleanToken(row);
    const key = label.toLowerCase();
    if (!label || seen.has(key)) continue;
    seen.add(key);
    out.push(label);
    if (out.length >= 40) break;
  }
  return out;
}

function exactAspectValue(typed, allowed, { aliasTo } = {}) {
  if (!Array.isArray(allowed) || !allowed.length) return '';
  const candidates = [cleanToken(typed), cleanToken(aliasTo)].filter(Boolean);
  for (const candidate of candidates) {
    const hit = allowed.find((row) => cleanToken(row).toLowerCase() === candidate.toLowerCase());
    if (hit) return cleanToken(hit);
  }
  return '';
}

function cleanToken(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

/**
 * @param {object} category
 * @param {Record<string, string>} selections
 * @param {{ browseAll?: boolean, liveAspectValues?: Record<string, string[]> }} options
 */
export function buildHuntSearch(category, selections = {}, options = {}) {
  const browseAll = Boolean(options.browseAll);
  const live = options.liveAspectValues || {};
  const keywords = [category?.browseQuery || ''];
  const aspectParts = [];

  if (!browseAll) {
    for (const field of category?.fields || []) {
      const value = cleanToken(selections[field.id]);
      if (!value) continue;
      keywords.push(value);
      if (field.role === 'brand') {
        const canonical = canonicalBrandName(value);
        if (canonical && !value.toLowerCase().includes(canonical.toLowerCase())) keywords.push(canonical);
      }
      if (!field.aspectName) continue;
      const matched = exactAspectValue(value, live[field.id], {
        aliasTo: field.role === 'brand' ? canonicalBrandName(value) : '',
      });
      if (matched) aspectParts.push(`${field.aspectName}:${matched.replace(/[{}|,]/g, '')}`);
    }
  }

  const minRaw = cleanToken(selections.minPrice);
  const maxRaw = cleanToken(selections.maxPrice);
  const minPrice = /^\d+(\.\d{1,2})?$/.test(minRaw) ? minRaw : '';
  const maxPrice = /^\d+(\.\d{1,2})?$/.test(maxRaw) ? maxRaw : '';
  const conditionIds = HUNT_CONDITIONS.some((row) => row.id === selections.conditionIds)
    ? selections.conditionIds
    : '';

  return {
    q: keywords.filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(),
    categoryId: String(category?.ebayCategoryId || ''),
    minPrice,
    maxPrice,
    conditionIds,
    aspectFilter: aspectParts.join('|'),
    browseAll,
    normalizedBrand: browseAll ? '' : canonicalBrandName(selections.brand || selections.make || ''),
    normalizedModel: browseAll ? '' : cleanToken(selections.model || selections.consoleModel || ''),
  };
}
