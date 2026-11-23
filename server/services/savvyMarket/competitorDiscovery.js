/**
 * Split authorized search hits into the searched item, a few alternatives,
 * and accessories. Listings are not invented here.
 */

const ACCESSORY =
  /\b(stand|shock mount|mount|cable|xlr cable|pop filter|windscreen|foam|boom arm|arm|adapter|case|cover|skin|floor mat|mats|brake|cabin filter|owner'?s manual|key fob|emblem|cargo liner|wheel|tire|tyre)\b/i;

const PART_FOR = /\b(for|fits|compatible with)\b/i;

function text(hit) {
  return String(hit.title || '');
}

function isAccessoryTitle(title, category) {
  if (ACCESSORY.test(title)) return true;
  if (category === 'vehicle' && PART_FOR.test(title)) return true;
  if (category === 'microphone' && PART_FOR.test(title) && !/\bmicrophones?\b/i.test(title)) return true;
  return false;
}

function includesToken(title, token) {
  if (!token) return true;
  return title.toLowerCase().includes(String(token).toLowerCase());
}

function isTargetHit(hit, normalized) {
  const title = text(hit);
  if (isAccessoryTitle(title, normalized.category)) return false;
  if (normalized.category === 'microphone') {
    if (normalized.model && !includesToken(title, normalized.model)) return false;
    if (normalized.brand && !normalized.attributes.generic && !includesToken(title, normalized.brand)) return false;
    if (normalized.attributes.generic) {
      return /\b(microphone|mic)\b/i.test(title);
    }
    return true;
  }
  if (normalized.category === 'vehicle') {
    if (normalized.brand && !includesToken(title, normalized.brand === 'chevy' ? 'chevrolet' : normalized.brand) && !includesToken(title, normalized.brand)) {
      return false;
    }
    if (normalized.model && !includesToken(title, normalized.model)) return false;
    if (normalized.attributes.year && !title.includes(String(normalized.attributes.year))) return false;
    return Boolean(normalized.model);
  }
  if (normalized.category === 'hotel') {
    return normalized.normalizedSubject
      .split(' ')
      .filter((word) => word.length > 3)
      .every((word) => title.toLowerCase().includes(word));
  }
  return false;
}

function productKey(hit, normalized) {
  const title = text(hit).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (normalized.category === 'microphone') {
    const model = title.match(/\b(sm\d{1,3}[a-z]{0,3}|podmic|yeti|mv\d[a-z0-9]*)\b/);
    const brand = title.split(' ').slice(0, 2).join(' ');
    return model ? `${brand.split(' ')[0]} ${model[1]}` : title.split(' ').slice(0, 4).join(' ');
  }
  return title.split(' ').slice(0, 6).join(' ');
}

function classifyPriceBand(price, targetPrices) {
  if (!targetPrices.length || !Number.isFinite(price)) {
    return {
      relationshipType: 'direct_competitor',
      rationale: 'Same product type in authorized results. A price band was not assigned because the target price sample is incomplete.',
    };
  }
  const sorted = [...targetPrices].sort((a, b) => a - b);
  const mid = sorted[Math.floor(sorted.length / 2)];
  if (price < mid * 0.7) {
    return {
      relationshipType: 'budget_alternative',
      rationale: 'Lower asking price than the searched item in the same authorized result set. Not valued as the same product.',
    };
  }
  if (price > mid * 1.4) {
    return {
      relationshipType: 'premium_alternative',
      rationale: 'Higher asking price than the searched item in the same authorized result set. Not valued as the same product.',
    };
  }
  return {
    relationshipType: 'direct_competitor',
    rationale: 'Similar asking-price band and product type. Compared separately from the searched model.',
  };
}

function discoverCompetitors(validHits, normalized, limits = {}) {
  const maxCompetitors = limits.maxCompetitors || 5;
  const maxAccessories = limits.maxAccessories || 3;
  const targetHits = [];
  const other = [];
  const accessories = [];

  for (const hit of validHits) {
    const title = text(hit);
    if (isAccessoryTitle(title, normalized.category)) {
      accessories.push(hit);
      continue;
    }
    if (isTargetHit(hit, normalized)) targetHits.push(hit);
    else other.push(hit);
  }

  const categoryDiscovery = Boolean(normalized.attributes?.generic) && normalized.category === 'microphone';
  const pool = categoryDiscovery ? [...targetHits, ...other] : other;
  if (categoryDiscovery) {
    targetHits.length = 0;
  }

  const targetPrices = targetHits
    .filter((hit) => hit.offerType === 'asking')
    .map((hit) => hit.price);

  const seen = new Set();
  const competitors = [];
  for (const hit of pool) {
    if (normalized.category === 'microphone' && !/\b(microphone|mic)\b/i.test(text(hit))) continue;
    if (normalized.category === 'vehicle') {
      const title = text(hit);
      if (normalized.attributes.year && !title.includes(String(normalized.attributes.year)) && normalized.model && text(hit).toLowerCase().includes(String(normalized.model).toLowerCase())) {
        // same name, different year — keep, but mark non-equivalent below
      }
    }
    const key = productKey(hit, normalized);
    if (seen.has(key)) continue;
    seen.add(key);
    const band = classifyPriceBand(hit.price, targetPrices);
    let rationale = band.rationale;
    if (normalized.category === 'vehicle' && normalized.model && !text(hit).toLowerCase().includes(String(normalized.model).toLowerCase())) {
      rationale = `Different trim or model (${key}). Not treated as an equivalent ${normalized.model}. ${rationale}`;
    }
    if (normalized.category === 'vehicle' && normalized.attributes.year && !text(hit).includes(String(normalized.attributes.year))) {
      rationale = `Different model year. Not treated as an equivalent ${normalized.attributes.year} ${normalized.model || 'vehicle'}. ${rationale}`;
    }
    competitors.push({ hit, relationshipType: band.relationshipType, rationale, productKey: key });
    if (competitors.length >= maxCompetitors) break;
  }

  const accessoryRows = accessories.slice(0, maxAccessories).map((hit) => ({
    hit,
    relationshipType: 'related_accessory',
    rationale: 'Listing title identifies an accessory or part, so it is kept out of competitor pricing.',
    productKey: productKey(hit, normalized),
  }));

  const warnings = [];
  if (categoryDiscovery) {
    warnings.push('This query names a product type, not one model. Alternatives are listed separately and are not averaged into one value.');
  } else if (targetHits.length === 0) {
    warnings.push('No authorized listing matched the searched item closely enough to save.');
  }
  if (competitors.length < 3 && targetHits.length > 0) {
    warnings.push('Fewer than 3 relevant alternatives were present in the authorized result set. The search was not expanded without a limit.');
  }

  return { targetHits, competitors, accessories: accessoryRows, warnings };
}

module.exports = {
  discoverCompetitors,
  isAccessoryTitle,
  isTargetHit,
};
