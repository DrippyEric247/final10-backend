/**
 * Normalize a listing title into a specific collectible identity.
 * Alias lists identify products. They are not demand, sales, or scarcity claims.
 */

const { COLLECTOR_CATEGORIES } = require('./constants');

const WHOLESALE_RE =
  /\b(wholesale|bulk|mixed lot|lot of\s+\d+|random lot|grab bag|liquidation|mystery pallet|untested lot)\b/i;

function collapse(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalize(value) {
  return collapse(value).toLowerCase();
}

function titleCaseToken(value) {
  return collapse(value)
    .split(' ')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function findMatch(text, patterns) {
  for (const pattern of patterns) {
    const match = text.match(pattern.re);
    if (match) return { ...pattern, match };
  }
  return null;
}

const CATEGORY_PATTERNS = [
  {
    category: 'comics',
    re: /\b(comic|cgc\s*\d|amazing spider-man|batman|action comics|x-men)\b/i,
  },
  {
    category: 'coins',
    re: /\b(morgan silver dollar|peace dollar|pcgs|ngc|double eagle|walking liberty|mint mark)\b/i,
  },
  {
    category: 'watches',
    re: /\b(rolex|omega|patek|audemars|submariner|speedmaster|datejust|seamaster)\b/i,
  },
  {
    category: 'sneakers',
    re: /\b(air jordan|nike dunk|yeezy|new balance|adidas|sneakers?)\b/i,
  },
  {
    category: 'memorabilia',
    re: /\b(jersey|autograph|psa\/dna|psa dna|jsa\b|game-used|game used|signed ball|rookie ticket stub)\b/i,
  },
  {
    category: 'trading_cards',
    re: /\b(pokemon|pokémon|charizard|topps|panini|prizm|magic the gathering|\bmtg\b|yu-gi-oh|yugioh|psa\s*\d|bgs\s*\d)\b/i,
  },
  {
    category: 'retro_gaming',
    re: /\b(snes|super nintendo|nes\b|nintendo entertainment system|n64|game boy|gamecube|sega genesis|playstation 1|ps1|world championships)\b/i,
  },
  {
    category: 'automotive_collectibles',
    re: /\b(e30|e46 m3|air-cooled|porsche 911|mustang|corvette|barn find|vin\b)\b/i,
  },
  {
    category: 'fashion',
    re: /\b(louis vuitton|supreme|murakami|off-white|gucci|chanel|keepall|bandana)\b/i,
  },
  {
    category: 'electronics',
    re: /\b(iphone|playstation|cfi-\d|macbook|steam deck|game boy|sealed console|walkman)\b/i,
  },
];

function detectCategory(text) {
  const found = CATEGORY_PATTERNS.find((pattern) => pattern.re.test(text));
  return found ? found.category : null;
}

function gradeFrom(text) {
  const match = text.match(/\b(PSA|BGS|CGC|SGC|PCGS|NGC)\s*\/?\s*(DNA|MS)?\s*([0-9]+(?:\.[0-9])?)?/i);
  if (!match) return null;
  const company = match[1].toUpperCase();
  const extra = match[2] ? `/${match[2].toUpperCase()}` : '';
  const grade = match[3] ? ` ${match[3]}` : '';
  return `${company}${extra}${grade}`.trim();
}

function identifierList(text) {
  const ids = [];
  const cardNo = text.match(/\b(\d{1,3}\s*\/\s*\d{1,3})\b/);
  if (cardNo) ids.push(cardNo[1].replace(/\s+/g, ''));
  const hash = text.match(/#\s*([0-9]{1,4}[a-z]?)/i);
  if (hash) ids.push(`#${hash[1]}`);
  const style = text.match(/\b([A-Z]{1,3}\d{3,5}-\d{3})\b/);
  if (style) ids.push(style[1].toUpperCase());
  const ref = text.match(/\b(\d{5,6}[A-Z]{1,4})\b/);
  if (ref) ids.push(ref[1].toUpperCase());
  const modelCode = text.match(/\b(CFI-\d{4}[A-Z]?)\b/i);
  if (modelCode) ids.push(modelCode[1].toUpperCase());
  return Array.from(new Set(ids));
}

function editionFrom(text) {
  const match = text.match(/\b(1st edition|first edition|shadowless|unlimited|limited)\b/i);
  return match ? titleCaseToken(match[1]) : null;
}

function releaseFrom(text) {
  const match = text.match(/\b(19|20)\d{2}\b/);
  return match ? match[0] : null;
}

function conditionLabel(text, category) {
  const grade = gradeFrom(text);
  if (grade) return grade;
  if (/\b(cib|complete in box)\b/i.test(text)) return 'CIB';
  if (/\bsealed\b/i.test(text) || /\bnew\b/i.test(text)) return 'Sealed';
  if (/\b(loose|cartridge only)\b/i.test(text)) return 'Loose';
  if (/\bused\b/i.test(text)) return 'Used';
  if (category === 'sneakers') {
    const size = text.match(/\bsize\s*(\d{1,2}(?:\.\d)?)/i);
    return size ? `Size ${size[1]}` : null;
  }
  return null;
}

const BRAND_RULES = [
  { re: /\bpokemon|pokémon|charizard\b/i, brand: 'Pokemon' },
  { re: /\btopps\b/i, brand: 'Topps' },
  { re: /\bpanini\b/i, brand: 'Panini' },
  { re: /\bmagic the gathering|\bmtg\b/i, brand: 'Wizards of the Coast' },
  { re: /\bair jordan|\bjordan\b/i, brand: 'Jordan' },
  { re: /\bnike\b/i, brand: 'Nike' },
  { re: /\badidas|yeezy\b/i, brand: 'Adidas' },
  { re: /\bnew balance\b/i, brand: 'New Balance' },
  { re: /\brolex\b/i, brand: 'Rolex' },
  { re: /\bomega\b/i, brand: 'Omega' },
  { re: /\bnintendo\b/i, brand: 'Nintendo' },
  { re: /\bsega\b/i, brand: 'Sega' },
  { re: /\bsony|playstation\b/i, brand: 'Sony' },
  { re: /\bapple|iphone|macbook\b/i, brand: 'Apple' },
  { re: /\blouis vuitton\b/i, brand: 'Louis Vuitton' },
  { re: /\bsupreme\b/i, brand: 'Supreme' },
  { re: /\bbmw\b/i, brand: 'BMW' },
  { re: /\bporsche\b/i, brand: 'Porsche' },
  { re: /\bford\b/i, brand: 'Ford' },
  { re: /\bmarvel|spider-man|spider man\b/i, brand: 'Marvel' },
];

function brandFrom(text, category) {
  if (category === 'coins' && /morgan/i.test(text)) return 'US Mint';
  const found = BRAND_RULES.find((rule) => rule.re.test(text));
  return found ? found.brand : null;
}

function modelFrom(text, category) {
  const named = findMatch(text, [
    { re: /\bcharizard\b/i, model: 'Charizard' },
    { re: /\bmike trout\b/i, model: 'Mike Trout' },
    { re: /\bair jordan\s*1\b/i, model: 'Air Jordan 1 Retro High OG' },
    { re: /\bdunk low\b/i, model: 'Dunk Low' },
    { re: /\byeezy\s*350(?:\s*v2)?\b/i, model: 'Yeezy 350 V2' },
    { re: /\bsubmariner(?:\s+date)?\b/i, model: 'Submariner Date' },
    { re: /\bspeedmaster\b/i, model: 'Speedmaster' },
    { re: /\bsuper mario world\b/i, model: 'Super Mario World' },
    { re: /\bworld championships\b/i, model: 'Nintendo World Championships' },
    { re: /\biphone\s*15\s*pro\b/i, model: 'iPhone 15 Pro' },
    { re: /\bplaystation\s*5\b/i, model: 'PlayStation 5' },
    { re: /\bkeepall\b/i, model: 'Keepall' },
    { re: /\be30\s*m3\b/i, model: 'E30 M3' },
    { re: /\bmorgan silver dollar\b/i, model: 'Morgan Silver Dollar' },
    { re: /\bamazing spider-man\b/i, model: 'Amazing Spider-Man' },
    { re: /\bgame[-\s]?used jersey\b/i, model: 'Game-used jersey' },
    { re: /\bmichael jordan\b/i, model: 'Michael Jordan' },
  ]);
  if (named) return named.model;
  if (category === 'retro_gaming') {
    const stripped = collapse(
      text.replace(/\b(snes|super nintendo|cib|complete in box|sealed|cartridge|nintendo|1990|gold)\b/gi, ' ')
    );
    if (stripped.length > 3 && !WHOLESALE_RE.test(stripped)) return titleCaseToken(stripped);
  }
  return null;
}

function variantFrom(text, category) {
  if (/\bholo\b/i.test(text)) return 'Holo';
  if (/\bchicago\b/i.test(text) && category === 'sneakers') return 'Chicago';
  if (/\bmurakami\b/i.test(text)) return 'Murakami';
  if (/\bgold cartridge\b/i.test(text)) return 'Gold cartridge';
  const color = text.match(/\b(black|white|red|blue|green)\b/i);
  if (category === 'sneakers' && color) return titleCaseToken(color[1]);
  return null;
}

function setNameFrom(text) {
  const match = text.match(/\b(base set|topps chrome|prizm|obsidian)\b/i);
  return match ? titleCaseToken(match[1]) : null;
}

function keywordOnly(text, category) {
  if (!category) return true;
  const residual = canonicalize(text)
    .replace(WHOLESALE_RE, ' ')
    .replace(
      /\b(trading cards?|pokemon cards?|cards?|sneakers?|shoes?|watches?|retro games?|video games?|electronics?|fashion|automotive|cars?|coins?|comics?|memorabilia|collectibles?|vintage|rare|mixed|mystery|pallet|untested|lot|of|the|and)\b/g,
      ' '
    )
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
  return residual.length < 3;
}

function identityKey(parts) {
  return [
    parts.category || 'unknown',
    parts.brand,
    parts.model,
    parts.release,
    parts.variant,
    parts.edition,
    parts.setName,
    parts.condition,
    ...(parts.identifiers || []),
  ]
    .map((part) => canonicalize(part || ''))
    .filter(Boolean)
    .join('|');
}

function identifyCollectible(title) {
  const text = collapse(title).slice(0, 240);
  const wholesaleLot = WHOLESALE_RE.test(text);
  const category = detectCategory(text);
  if (!text || !category || !COLLECTOR_CATEGORIES.includes(category)) {
    return {
      raw: text,
      category: category && COLLECTOR_CATEGORIES.includes(category) ? category : null,
      brand: null,
      model: null,
      release: null,
      variant: null,
      edition: null,
      setName: null,
      condition: null,
      identifiers: [],
      specificity: 'generic',
      wholesaleLot,
      identityKey: identityKey({ category: category || 'unknown', wholesaleLot: wholesaleLot ? 'lot' : '' }),
      canonicalName: text || 'Unknown listing',
    };
  }

  const brand = brandFrom(text, category);
  const model = modelFrom(text, category);
  const identifiers = identifierList(text);
  const edition = editionFrom(text);
  const variant = variantFrom(text, category);
  const setName = setNameFrom(text);
  const condition = conditionLabel(text, category);
  const release = releaseFrom(text);
  const generic = keywordOnly(text, category) || (!model && identifiers.length === 0 && !setName);
  let specificity = 'generic';
  if (!generic && model && (identifiers.length || condition || edition || variant || setName || release)) {
    specificity = 'exact';
  } else if (!generic && (model || brand || identifiers.length)) {
    specificity = 'partial';
  }

  const nameParts = [release, brand, model, setName, variant, edition, condition, identifiers[0]].filter(Boolean);
  return {
    raw: text,
    category,
    brand,
    model,
    release,
    variant,
    edition,
    setName,
    condition,
    identifiers,
    specificity,
    wholesaleLot,
    identityKey: identityKey({
      category,
      brand,
      model,
      release,
      variant,
      edition,
      setName,
      condition,
      identifiers,
    }),
    canonicalName: nameParts.join(' ') || text,
  };
}

module.exports = {
  identifyCollectible,
  identityKey,
};
