const TOP_LEVEL_AMOUNT_KEYS = {
  lowestAskAmount: ['lowestAskAmount'],
  highestBidAmount: ['highestBidAmount'],
  sellFasterAmount: ['sellFasterAmount'],
  earnMoreAmount: ['earnMoreAmount'],
  flexLowestAskAmount: ['flexLowestAskAmount'],
};

const NESTED_AMOUNT_KEYS = {
  lowestAskAmount: ['lowestAsk', 'lowestAskAmount'],
  highestBidAmount: ['highestBidAmount', 'highestBid'],
  sellFasterAmount: ['sellFaster', 'sellFasterAmount'],
  earnMoreAmount: ['earnMore', 'earnMoreAmount'],
  flexLowestAskAmount: ['lowestAsk', 'flexLowestAskAmount'],
};

function firstPresent(source, keys) {
  if (!source || typeof source !== 'object') return null;
  for (const key of keys) {
    if (source[key] != null && source[key] !== '') return source[key];
  }
  return null;
}

function nestedMarketObjects(row) {
  if (!row || typeof row !== 'object') return [];
  return ['standardMarketData', 'flexMarketData', 'directMarketData']
    .map((key) => row[key])
    .filter((value) => value && typeof value === 'object');
}

function resolveMarketAmounts(row) {
  const resolved = {};
  const sources = {};
  for (const field of Object.keys(TOP_LEVEL_AMOUNT_KEYS)) {
    const topValue = firstPresent(row, TOP_LEVEL_AMOUNT_KEYS[field]);
    if (topValue != null) {
      resolved[field] = topValue;
      sources[field] = 'top_level';
      continue;
    }
    let nestedValue = null;
    let nestedSource = null;
    for (const nested of nestedMarketObjects(row)) {
      nestedValue = firstPresent(nested, NESTED_AMOUNT_KEYS[field]);
      if (nestedValue != null) {
        nestedSource = nested === row.standardMarketData
          ? 'standardMarketData'
          : nested === row.flexMarketData
            ? 'flexMarketData'
            : 'directMarketData';
        break;
      }
    }
    resolved[field] = nestedValue;
    sources[field] = nestedSource;
  }
  return { amounts: resolved, sources };
}

function isMarketErrorPayload(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return false;
  const hasMarketShape = Boolean(
    payload.productId ||
      payload.variantId ||
      payload.lowestAskAmount != null ||
      payload.highestBidAmount != null ||
      payload.standardMarketData ||
      payload.flexMarketData ||
      payload.directMarketData
  );
  if (hasMarketShape) return false;
  return (
    payload.errorMessage != null ||
    payload.message != null ||
    payload.error != null ||
    Number(payload.statusCode) >= 400
  );
}

function marketRows(payload) {
  if (Array.isArray(payload)) return payload.filter((item) => item && typeof item === 'object');
  if (payload && typeof payload === 'object' && !isMarketErrorPayload(payload)) return [payload];
  return [];
}

function parseMarketPayload(payload, { productId = null, variantId = null } = {}) {
  if (isMarketErrorPayload(payload)) {
    return { ok: false, error: payload.errorMessage || payload.message || payload.error || 'market_data_error' };
  }
  const rows = marketRows(payload);
  const row = variantId
    ? rows.find((item) => String(item.variantId || '') === String(variantId)) || rows[0]
    : rows.find((item) => {
        const { amounts } = resolveMarketAmounts(item);
        return amounts.lowestAskAmount != null || amounts.highestBidAmount != null;
      }) || rows[0];
  if (!row) return { ok: false, error: 'empty_market_data' };
  const { amounts, sources } = resolveMarketAmounts(row);
  return {
    ok: true,
    productId: row.productId || productId,
    variantId: row.variantId || variantId,
    currencyCode: row.currencyCode || 'USD',
    lowestAskAmount: amounts.lowestAskAmount ?? null,
    highestBidAmount: amounts.highestBidAmount ?? null,
    sellFasterAmount: amounts.sellFasterAmount ?? null,
    earnMoreAmount: amounts.earnMoreAmount ?? null,
    flexLowestAskAmount: amounts.flexLowestAskAmount ?? null,
    sources,
    variantCount: rows.length,
  };
}

function summarizeProduct(product) {
  if (!product || typeof product !== 'object') return null;
  return {
    productId: product.productId || product.id || null,
    title: product.title || product.name || null,
    brand: product.brand || null,
    styleId: product.styleId || null,
    productType: product.productType || product.product_type || null,
    urlKey: product.urlKey || null,
  };
}

function variantRows(payload) {
  if (Array.isArray(payload)) return payload.filter((item) => item && typeof item === 'object');
  if (Array.isArray(payload?.variants)) return payload.variants;
  return [];
}

module.exports = {
  resolveMarketAmounts,
  parseMarketPayload,
  summarizeProduct,
  variantRows,
  isMarketErrorPayload,
};
