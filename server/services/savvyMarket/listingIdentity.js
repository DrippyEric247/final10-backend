/**
 * Validated listing identity. Title fragments are not products.
 */

const BRANDS = [
  'audio-technica',
  'electro-voice',
  'sennheiser',
  'shure',
  'rode',
  'neumann',
  'elgato',
  'hyperx',
  'fifine',
  'samson',
  'maono',
  'logitech',
  'bmw',
  'toyota',
  'honda',
  'ford',
  'chevrolet',
  'audi',
  'tesla',
];

const GENERIC_TOKENS = new Set([
  'dynamic',
  'usb',
  'xlr',
  'cardioid',
  'vocal',
  'vocals',
  'microphone',
  'microphones',
  'mic',
  'podcast',
  'podcasting',
  'broadcast',
  'recording',
  'studio',
  'gaming',
  'condenser',
  'new',
  'used',
  'pro',
  'professional',
]);

function clean(value) {
  return String(value || '').replace(/\s+/g, ' ').trim();
}

function findBrand(title) {
  const text = clean(title).toLowerCase();
  return BRANDS.find((brand) => new RegExp(`\\b${brand.replace('-', '\\-')}\\b`, 'i').test(text)) || null;
}

function conditionFrom(text) {
  if (/\b(brand new|new)\b/i.test(text)) return 'new';
  if (/\b(used|pre-owned|preowned)\b/i.test(text)) return 'used';
  if (/\brefurbished\b/i.test(text)) return 'refurbished';
  return null;
}

function accessoryType(title) {
  const match = String(title).match(/\b(shock mount|pop filter|windscreen|boom arm|cable|stand|mount|case|cover|adapter)\b/i);
  return match ? match[1].toLowerCase() : null;
}

function modelTokens(title, brand) {
  const words = clean(title).split(' ');
  const index = words.findIndex((word) => word.toLowerCase() === brand);
  if (index < 0) return [];
  const tokens = [];
  for (const word of words.slice(index + 1)) {
    if (GENERIC_TOKENS.has(word.toLowerCase())) break;
    if (accessoryType(word)) break;
    tokens.push(word);
    if (tokens.length === 2) break;
  }
  if (tokens[1] && !/^\d+[a-z]*$/i.test(tokens[1])) tokens.pop();
  return tokens;
}

function extractListingIdentity(title, { category = 'microphone', region = 'US', condition = null } = {}) {
  const text = clean(title);
  const brand = findBrand(text);
  const accessory = accessoryType(text);
  const yearMatch = text.match(/\b((?:19|20)\d{2})\b/);
  const tokens = brand ? modelTokens(text, brand) : [];
  const model = tokens.length ? tokens.join(' ').toUpperCase() : null;
  const resolvedCondition = conditionFrom(condition || text);

  if (!brand || !model || model.length < 2) {
    return { valid: false, reason: 'unvalidated_identity', title: text };
  }
  if (/^(for|fits|lightly|with|and)$/i.test(model)) {
    return { valid: false, reason: 'title_fragment', title: text };
  }

  const role = accessory ? 'accessory' : 'product';
  const canonicalName = [brand, model, accessory].filter(Boolean).join(' ');
  const canonicalKey = [
    category,
    region,
    brand,
    model,
    role === 'accessory' ? `accessory:${accessory}` : 'product',
    category === 'vehicle' && yearMatch ? yearMatch[1] : null,
  ].filter(Boolean).join('|');

  return {
    valid: true,
    role,
    brand,
    model,
    variant: tokens.length > 1 ? tokens.slice(1).join(' ').toUpperCase() : null,
    condition: resolvedCondition,
    category,
    region,
    accessory,
    canonicalName,
    canonicalKey,
    year: yearMatch ? Number(yearMatch[1]) : null,
  };
}

module.exports = {
  extractListingIdentity,
  findBrand,
};
