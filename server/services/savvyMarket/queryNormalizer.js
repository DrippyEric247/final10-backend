/**
 * Normalize a market search into category, identity, region, and currency.
 * Ambiguous words are not forced into a microphone.
 */

const { SUPPORTED_CATEGORIES } = require('./constants');

const AUDIO_CONTEXT =
  /\b(usb|xlr|podcast|podcasting|gaming|studio|vocal|vocals|condenser|dynamic|shure|rode|audio-technica|sennheiser|karaoke|streaming|headset|lavalier|yeti|sm7b|sm58|sm7db)\b/i;

const MIC_BRANDS = [
  'shure',
  'rode',
  'audio-technica',
  'sennheiser',
  'neumann',
  'akg',
  'electro-voice',
  'samson',
  'blue',
  'elgato',
  'fifine',
  'hyperx',
  'logitech',
  'maono',
  'tonor',
  'razer',
  'mxl',
];

const VEHICLE_BRANDS = [
  'bmw',
  'toyota',
  'honda',
  'ford',
  'chevrolet',
  'chevy',
  'audi',
  'mercedes',
  'mercedes-benz',
  'tesla',
  'lexus',
  'nissan',
  'hyundai',
  'kia',
  'porsche',
  'volkswagen',
  'vw',
  'subaru',
  'mazda',
  'jeep',
  'gmc',
  'cadillac',
  'volvo',
  'jaguar',
];

const HOTEL_WORDS =
  /\b(hotel|hotels|inn|resort|motel|airbnb|accommodation|accommodations|hostel|marriott|hilton|hyatt|westin|sheraton)\b/i;

function collapse(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim();
}

function canonicalize(value) {
  return collapse(value).toLowerCase();
}

function detectRegionCurrency(text, explicitRegion) {
  const regionHint = canonicalize(explicitRegion || '');
  const q = canonicalize(text);
  if (regionHint === 'ca' || /\b(canada|cad)\b/.test(q)) return { region: 'CA', currency: 'CAD' };
  if (regionHint === 'gb' || regionHint === 'uk' || /\b(uk|united kingdom|gbp|£)\b/.test(q)) {
    return { region: 'GB', currency: 'GBP' };
  }
  if (regionHint === 'eu' || /\beur\b/.test(q)) return { region: 'EU', currency: 'EUR' };
  if (regionHint && /^[a-z]{2}$/.test(regionHint)) {
    return { region: regionHint.toUpperCase(), currency: 'USD' };
  }
  return { region: 'US', currency: 'USD' };
}

function parseDates(text, context) {
  const fromBodyIn = context.checkIn ? String(context.checkIn).slice(0, 10) : null;
  const fromBodyOut = context.checkOut ? String(context.checkOut).slice(0, 10) : null;
  if (fromBodyIn && fromBodyOut) return { checkIn: fromBodyIn, checkOut: fromBodyOut };
  const match = String(text).match(/(\d{4}-\d{2}-\d{2})\s*(?:to|-|–|through)\s*(\d{4}-\d{2}-\d{2})/i);
  if (!match) return { checkIn: null, checkOut: null };
  return { checkIn: match[1], checkOut: match[2] };
}

function parseOccupancy(text, context) {
  if (Number.isFinite(Number(context.occupancy)) && Number(context.occupancy) > 0) {
    return Math.floor(Number(context.occupancy));
  }
  const match = String(text).match(/\b(\d{1,2})\s*(?:guests|adults|people|persons)\b/i);
  return match ? Number(match[1]) : null;
}

function findBrand(text, brands) {
  const q = canonicalize(text);
  const found = brands.find((brand) => new RegExp(`\\b${brand.replace('-', '\\-')}\\b`, 'i').test(q));
  return found || null;
}

function classify(text) {
  const q = canonicalize(text);
  if (!q) return 'unsupported';
  if (HOTEL_WORDS.test(q)) return 'hotel';
  if (/\bmicrophones?\b/.test(q)) return 'microphone';
  if (/\bmic\b/.test(q)) return AUDIO_CONTEXT.test(q) ? 'microphone' : 'ambiguous';
  const vehicleBrand = findBrand(q, VEHICLE_BRANDS);
  const year = q.match(/\b(19|20)\d{2}\b/);
  if (vehicleBrand && (year || /\b(sedan|suv|coupe|truck|wagon|mileage|miles|trim)\b/.test(q) || /[a-z]\d{2,4}[a-z]?/i.test(q))) {
    return 'vehicle';
  }
  if (vehicleBrand && year) return 'vehicle';
  return 'unsupported';
}

function modelAfterBrand(text, brand) {
  if (!brand) return null;
  const q = collapse(text);
  const re = new RegExp(`\\b${brand}\\b\\s+([a-z0-9][a-z0-9-]{1,24})`, 'i');
  const match = q.match(re);
  if (!match) return null;
  const token = match[1];
  if (/^(microphone|mic|hotel|inn|car|sedan|suv)$/i.test(token)) return null;
  return token;
}

function microphoneModel(text) {
  const explicit = text.match(/\b(sm\d{1,3}[a-z]{0,3}|mv\d[a-z0-9]*|podmic|yeti|at\d{4}|sm7db)\b/i);
  return explicit ? explicit[1] : null;
}

function usageFromText(text) {
  const q = canonicalize(text);
  if (/\bgaming\b/.test(q)) return 'gaming';
  if (/\bpodcast/.test(q)) return 'podcast';
  if (/\bstudio\b/.test(q) || /\bvocal/.test(q)) return 'studio_vocal';
  return null;
}

function normalizeQuery(raw, context = {}) {
  const text = collapse(raw).slice(0, 200);
  const category = classify(text);
  const { region, currency } = detectRegionCurrency(text, context.region);
  const dates = parseDates(text, context);
  const occupancy = parseOccupancy(text, context);
  const warnings = [];

  const base = {
    raw: text,
    normalizedSubject: canonicalize(text),
    category: SUPPORTED_CATEGORIES.includes(category) ? category : category,
    industry: null,
    brand: null,
    model: null,
    productType: null,
    region,
    currency,
    attributes: {},
    variants: {},
    support: 'unsupported',
    comparisonBlocked: false,
    blockReason: null,
    warnings,
    canonicalKey: '',
    subjectKey: '',
  };

  if (!text) {
    base.blockReason = 'empty_query';
    base.warnings.push('Enter a product or service to research.');
    return base;
  }

  if (category === 'ambiguous') {
    base.support = 'ambiguous';
    base.blockReason = 'ambiguous_query';
    base.warnings.push(
      'This search is ambiguous. "mic" is not treated as a microphone unless the query also names audio gear, a brand, or a use such as podcast or gaming.'
    );
    base.canonicalKey = `ambiguous|${region}|${base.normalizedSubject}`;
    base.subjectKey = base.canonicalKey;
    return base;
  }

  if (category === 'unsupported') {
    base.support = 'unsupported';
    base.blockReason = 'unsupported_category';
    base.warnings.push(
      'V0.1 researches microphones, vehicles, and hotels only. This search does not have a reliable provider category.'
    );
    base.canonicalKey = `unsupported|${region}|${base.normalizedSubject}`;
    base.subjectKey = base.canonicalKey;
    return base;
  }

  if (category === 'microphone') {
    const model = microphoneModel(text);
    const brand = findBrand(text, MIC_BRANDS);
    const usage = usageFromText(text);
    const generic = !model;
    base.industry = 'consumer_electronics';
    base.productType = 'microphone';
    base.brand = brand;
    base.model = model ? model.toUpperCase() : null;
    base.support = 'supported';
    base.attributes = {
      generic,
      usage,
      connection: /\bxlr\b/i.test(text) ? 'xlr' : /\busb\b/i.test(text) ? 'usb' : null,
    };
    base.variants = { usage, connection: base.attributes.connection };
    const identity = generic
      ? base.normalizedSubject
      : [brand, base.model, 'microphone'].filter(Boolean).join(' ');
    base.normalizedSubject = canonicalize(identity);
    base.canonicalKey = ['microphone', region, brand || '-', base.model || base.normalizedSubject].join('|');
  }

  if (category === 'vehicle') {
    const yearMatch = text.match(/\b((?:19|20)\d{2})\b/);
    const brand = findBrand(text, VEHICLE_BRANDS);
    const model = modelAfterBrand(text, brand);
    const miles = text.match(/\b(\d[\d,]*)\s*(?:miles|mi)\b/i);
    base.industry = 'automotive';
    base.productType = 'vehicle';
    base.brand = brand;
    base.model = model ? model.toUpperCase() : null;
    base.support = 'supported';
    base.attributes = {
      year: yearMatch ? Number(yearMatch[1]) : null,
      trim: model ? model.toUpperCase() : null,
      mileage: miles ? Number(String(miles[1]).replace(/,/g, '')) : null,
      generic: !model,
    };
    base.variants = { year: base.attributes.year, trim: base.attributes.trim };
    if (!base.attributes.year) {
      warnings.push('Model year was not in the query. Listings from other years are not treated as the same vehicle.');
    }
    const identity = [base.attributes.year, brand, base.model].filter(Boolean).join(' ');
    base.normalizedSubject = canonicalize(identity || text);
    base.canonicalKey = [
      'vehicle',
      region,
      brand || '-',
      base.model || '-',
      base.attributes.year || 'year-unknown',
    ].join('|');
  }

  if (category === 'hotel') {
    base.industry = 'travel';
    base.productType = 'hotel';
    base.brand = findBrand(text, ['marriott', 'hilton', 'hyatt', 'westin', 'sheraton']);
    base.support = 'supported';
    base.attributes = {
      checkIn: dates.checkIn,
      checkOut: dates.checkOut,
      occupancy,
      generic: true,
    };
    base.variants = { checkIn: dates.checkIn, checkOut: dates.checkOut, occupancy };
    if (!dates.checkIn || !dates.checkOut) {
      base.comparisonBlocked = true;
      base.blockReason = 'travel_dates_required';
      warnings.push(
        'Hotel prices depend on travel dates. Add check-in and check-out dates before a comparison is treated as equivalent.'
      );
    } else if (dates.checkOut <= dates.checkIn) {
      base.comparisonBlocked = true;
      base.blockReason = 'travel_dates_invalid';
      warnings.push('Check-out must be after check-in.');
    }
    const place = canonicalize(text)
      .replace(HOTEL_WORDS, ' ')
      .replace(/\d{4}-\d{2}-\d{2}/g, ' ')
      .replace(/\b\d{1,2}\s*(guests|adults|people|persons)\b/g, ' ')
      .replace(/\b(to|through)\b/g, ' ');
    base.normalizedSubject = collapse(place) || canonicalize(text);
    base.model = null;
    base.canonicalKey = [
      'hotel',
      region,
      base.normalizedSubject,
      dates.checkIn || 'dates-missing',
      dates.checkOut || 'dates-missing',
      occupancy || 'occ-unknown',
    ].join('|');
  }

  base.subjectKey = base.canonicalKey;
  return base;
}

function offersShareComparisonFrame(left, right) {
  if (!left || !right) return false;
  if (left.category !== right.category) return false;
  if (left.region !== right.region) return false;
  if (left.currency !== right.currency) return false;
  if (left.category === 'hotel') {
    return (
      left.attributes.checkIn &&
      left.attributes.checkIn === right.attributes.checkIn &&
      left.attributes.checkOut === right.attributes.checkOut &&
      left.attributes.occupancy === right.attributes.occupancy
    );
  }
  if (left.category === 'vehicle') {
    return (
      left.model &&
      left.model === right.model &&
      left.attributes.year === right.attributes.year &&
      left.attributes.trim === right.attributes.trim
    );
  }
  if (left.category === 'microphone') {
    if (left.attributes.generic || right.attributes.generic) return false;
    return left.brand === right.brand && left.model === right.model;
  }
  return false;
}

module.exports = {
  normalizeQuery,
  offersShareComparisonFrame,
  classify,
  MIC_BRANDS,
  VEHICLE_BRANDS,
};
