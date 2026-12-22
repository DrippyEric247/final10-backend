const {
  areStockXCredentialsConfigured,
  credentialPresence,
  getStockXConfig,
  isStockXCustomerFacingEnabled,
  isStockXIntegrationEnabled,
} = require('../config/stockxConfig');
const { getFounderConnectionStatus } = require('./stockxOAuthService');
const { stockxGet } = require('./stockxApiClient');

const CATEGORY_PROBES = [
  { category: 'sneakers', query: 'Jordan 1' },
  { category: 'apparel', query: 'Supreme hoodie' },
  { category: 'collectibles', query: 'Bearbrick' },
  { category: 'electronics', query: 'PlayStation 5' },
  { category: 'trading_cards', query: 'Pokemon booster' },
  { category: 'accessories', query: 'Louis Vuitton bag' },
];

const HISTORICAL_PROBES = [
  { name: 'seller_order_history', path: '/selling/orders/history', params: { pageNumber: 1, pageSize: 1 } },
  { name: 'product_sales', pathTemplate: '/catalog/products/{productId}/sales' },
  { name: 'product_sales_history', pathTemplate: '/catalog/products/{productId}/sales-history' },
  { name: 'variant_sales', pathTemplate: '/catalog/products/{productId}/variants/{variantId}/sales' },
  { name: 'variant_sales_history', pathTemplate: '/catalog/products/{productId}/variants/{variantId}/sales-history' },
];

const MARKET_SAMPLE_PRODUCTS = [
  { brand: 'Jordan', query: 'Jordan 1 Retro High OG' },
  { brand: 'Jordan', query: 'Jordan 4 Retro' },
  { brand: 'Nike', query: 'Nike Dunk Low' },
  { brand: 'Nike', query: 'Nike Air Force 1 Low' },
  { brand: 'Yeezy', query: 'Yeezy Boost 350 V2' },
];

const PREFERRED_SIZES = ['8', '9', '10', '10.5', '11'];
const AUDIT_REQUEST_GAP_MS = 1100;
const RATE_LIMIT_RETRY_MS = 8000;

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

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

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

function summarizeErrorBody(data) {
  if (!data) return null;
  if (typeof data === 'string') return data.slice(0, 220);
  return (
    data.errorMessage ||
    data.message ||
    data.error ||
    data.statusCode ||
    'request_failed'
  );
}

function classifyStockXResult(status, data) {
  const message = summarizeErrorBody(data);
  if (status >= 200 && status < 300) {
    return { class: 'success', message: null };
  }
  if (status === 401 || status === 403) {
    return { class: 'insufficient_permissions_or_auth', message };
  }
  if (status === 429) {
    return { class: 'rate_limit', message };
  }
  if (status === 400 && /billing and shipping/i.test(String(message || ''))) {
    return { class: 'account_setup_required', message };
  }
  if (status === 400 || status === 404 || status === 422) {
    return { class: 'invalid_request', message };
  }
  if (status >= 500) {
    return { class: 'upstream_error', message };
  }
  return { class: 'other_http_error', message };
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

function marketRows(payload) {
  if (Array.isArray(payload)) return payload.filter((item) => item && typeof item === 'object');
  if (payload && typeof payload === 'object' && !isMarketErrorPayload(payload)) return [payload];
  return [];
}

function summarizeMarket(payload) {
  if (isMarketErrorPayload(payload)) {
    return {
      received: false,
      fields: {},
      variantCount: 0,
      error: summarizeErrorBody(payload),
    };
  }
  const rows = marketRows(payload);
  const row =
    rows.find((item) => {
      const { amounts } = resolveMarketAmounts(item);
      return amounts.lowestAskAmount != null || amounts.highestBidAmount != null;
    }) || rows[0] || null;
  if (!row) {
    return { received: false, fields: {}, variantCount: 0 };
  }
  const fields = {
    lowestAskAmount: false,
    highestBidAmount: false,
    sellFasterAmount: false,
    earnMoreAmount: false,
    flexLowestAskAmount: false,
  };
  const fieldSources = {
    lowestAskAmount: null,
    highestBidAmount: null,
    sellFasterAmount: null,
    earnMoreAmount: null,
    flexLowestAskAmount: null,
  };
  for (const item of rows) {
    const { amounts, sources } = resolveMarketAmounts(item);
    for (const key of Object.keys(fields)) {
      if (amounts[key] != null) {
        fields[key] = true;
        fieldSources[key] = fieldSources[key] || sources[key];
      }
    }
  }
  const sample = resolveMarketAmounts(row);
  return {
    received: true,
    variantCount: rows.length,
    productId: row.productId || null,
    variantId: row.variantId || null,
    currencyCode: row.currencyCode || null,
    fields,
    fieldSources,
    nestedKeys: {
      standardMarketData: row.standardMarketData ? Object.keys(row.standardMarketData).sort() : [],
      flexMarketData: row.flexMarketData ? Object.keys(row.flexMarketData).sort() : [],
      directMarketData: row.directMarketData ? Object.keys(row.directMarketData).sort() : [],
    },
    liveProbe: {
      lowestAskAmount: sample.amounts.lowestAskAmount ?? null,
      highestBidAmount: sample.amounts.highestBidAmount ?? null,
      sellFasterAmount: sample.amounts.sellFasterAmount ?? null,
      earnMoreAmount: sample.amounts.earnMoreAmount ?? null,
    },
  };
}

function fillTemplate(template, values) {
  return String(template)
    .replace('{productId}', encodeURIComponent(values.productId || ''))
    .replace('{variantId}', encodeURIComponent(values.variantId || ''));
}

async function pacedStockXGet(path, params) {
  await sleep(AUDIT_REQUEST_GAP_MS);
  let result = await stockxGet(path, { params });
  if (result.status === 429) {
    await sleep(RATE_LIMIT_RETRY_MS);
    result = await stockxGet(path, { params });
  }
  return result;
}

function probeRecord(name, path, result) {
  const classified = classifyStockXResult(result.status, result.data);
  return {
    name,
    path,
    httpStatus: result.status,
    accessible: result.ok,
    errorClass: result.ok ? null : classified.class,
    error: result.ok ? null : classified.message,
  };
}

async function probeGet(name, path, params) {
  try {
    const result = await pacedStockXGet(path, params);
    return probeRecord(name, path, result);
  } catch (err) {
    return {
      name,
      path,
      httpStatus: err?.status || null,
      accessible: false,
      errorClass: 'request_failed',
      error: err?.code || err?.message || 'request_failed',
    };
  }
}

function variantSize(variant) {
  return variant?.variantValue || variant?.size || null;
}

function variantIdOf(variant) {
  return variant?.variantId || variant?.id || null;
}

function pickPreferredVariants(variantRows, limit = 3) {
  const chosen = [];
  for (const size of PREFERRED_SIZES) {
    const found = variantRows.find((row) => String(variantSize(row) || '') === size);
    if (found && !chosen.includes(found)) chosen.push(found);
    if (chosen.length >= limit) return chosen;
  }
  for (const row of variantRows) {
    if (chosen.length >= limit) break;
    if (!chosen.includes(row)) chosen.push(row);
  }
  return chosen;
}

function sizeLookup(variantRows) {
  const map = new Map();
  for (const row of variantRows) {
    const id = variantIdOf(row);
    if (id) map.set(String(id), variantSize(row));
  }
  return map;
}

function sampleMarketRows(payload, sizesByVariantId, limit = 5) {
  const rows = marketRows(payload);
  const preferred = [];
  for (const size of PREFERRED_SIZES) {
    const match = rows.find((row) => String(sizesByVariantId.get(String(row.variantId || '')) || '') === size);
    if (match) preferred.push(match);
    if (preferred.length >= limit) break;
  }
  const selected = preferred.length ? preferred : rows.slice(0, limit);
  return selected.map((row) => {
    const { amounts, sources } = resolveMarketAmounts(row);
    return {
      variantId: row.variantId || null,
      size: sizesByVariantId.get(String(row.variantId || '')) || null,
      currencyCode: row.currencyCode || null,
      highestBidAmount: amounts.highestBidAmount,
      lowestAskAmount: amounts.lowestAskAmount,
      sellFasterAmount: amounts.sellFasterAmount,
      earnMoreAmount: amounts.earnMoreAmount,
      sources,
    };
  });
}

function mergeFieldFlags(target, summary) {
  const fields = summary?.fields || {};
  for (const key of Object.keys(target)) {
    target[key] = Boolean(target[key] || fields[key]);
  }
  return target;
}

async function runMarketSampleAudit() {
  const samples = [];
  const fieldFlags = {
    lowestAskAmount: false,
    highestBidAmount: false,
    sellFasterAmount: false,
    earnMoreAmount: false,
    flexLowestAskAmount: false,
  };

  for (const probe of MARKET_SAMPLE_PRODUCTS) {
    const search = await pacedStockXGet('/catalog/search', {
      query: probe.query,
      pageNumber: 1,
      pageSize: 5,
    });
    const products = Array.isArray(search.data?.products) ? search.data.products : [];
    const match =
      products.find((row) => String(row.brand || '').toLowerCase().includes(probe.brand.toLowerCase())) ||
      products.find((row) => String(row.title || '').toLowerCase().includes(probe.brand.toLowerCase())) ||
      products[0] ||
      null;
    const product = summarizeProduct(match);
    if (!search.ok || !product?.productId) {
      samples.push({
        query: probe.query,
        brandWanted: probe.brand,
        searchStatus: search.status,
        accessible: false,
        errorClass: classifyStockXResult(search.status, search.data).class,
        error: summarizeErrorBody(search.data) || 'Catalog search did not return a product ID.',
      });
      continue;
    }

    const variantsResp = await pacedStockXGet(
      `/catalog/products/${encodeURIComponent(product.productId)}/variants`
    );
    const variantRows = Array.isArray(variantsResp.data)
      ? variantsResp.data
      : Array.isArray(variantsResp.data?.variants)
        ? variantsResp.data.variants
        : [];
    const sizesByVariantId = sizeLookup(variantRows);
    const chosen = pickPreferredVariants(variantRows, 3);

    const productMarket = await pacedStockXGet(
      `/catalog/products/${encodeURIComponent(product.productId)}/market-data`,
      { currencyCode: 'USD' }
    );
    const productSummary = summarizeMarket(productMarket.data);
    if (productMarket.ok) mergeFieldFlags(fieldFlags, productSummary);

    const variantSamples = [];
    for (const variant of chosen) {
      const variantId = variantIdOf(variant);
      if (!variantId) continue;
      const variantMarket = await pacedStockXGet(
        `/catalog/products/${encodeURIComponent(product.productId)}/variants/${encodeURIComponent(variantId)}/market-data`,
        { currencyCode: 'USD' }
      );
      const variantSummary = summarizeMarket(variantMarket.ok ? variantMarket.data : variantMarket.data);
      if (variantMarket.ok) mergeFieldFlags(fieldFlags, variantSummary);
      const classified = classifyStockXResult(variantMarket.status, variantMarket.data);
      variantSamples.push({
        variantId,
        size: variantSize(variant),
        httpStatus: variantMarket.status,
        accessible: variantMarket.ok,
        errorClass: variantMarket.ok ? null : classified.class,
        error: variantMarket.ok ? null : classified.message,
        currencyCode: variantSummary.currencyCode || 'USD',
        highestBidAmount: variantSummary.liveProbe?.highestBidAmount ?? null,
        lowestAskAmount: variantSummary.liveProbe?.lowestAskAmount ?? null,
        sellFasterAmount: variantSummary.liveProbe?.sellFasterAmount ?? null,
        earnMoreAmount: variantSummary.liveProbe?.earnMoreAmount ?? null,
        fieldSources: variantSummary.fieldSources || null,
      });
      if (!variantMarket.ok && classified.class === 'account_setup_required') {
        break;
      }
    }

    const productClassified = classifyStockXResult(productMarket.status, productMarket.data);
    samples.push({
      query: probe.query,
      productId: product.productId,
      title: product.title,
      brand: product.brand,
      variantsStatus: variantsResp.status,
      variantCount: variantRows.length,
      productMarket: {
        httpStatus: productMarket.status,
        accessible: productMarket.ok,
        errorClass: productMarket.ok ? null : productClassified.class,
        error: productMarket.ok ? null : productClassified.message,
        summary: productSummary,
        sizeSamples: productMarket.ok ? sampleMarketRows(productMarket.data, sizesByVariantId, 5) : [],
      },
      variantSamples,
    });
    if (!productMarket.ok && productClassified.class === 'account_setup_required') {
      break;
    }
  }

  return { samples, fieldFlags };
}

async function runStockXCapabilityAudit() {
  const startedAt = new Date().toISOString();
  const credentials = credentialPresence();
  const connection = await getFounderConnectionStatus();
  const report = {
    startedAt,
    finishedAt: null,
    readOnly: true,
    archivedMarketData: false,
    customerFacingEnabled: isStockXCustomerFacingEnabled(),
    integrationEnabled: isStockXIntegrationEnabled(),
    credentials,
    credentialsConfigured: areStockXCredentialsConfigured(),
    redirectUri: getStockXConfig().redirectUri,
    connection,
    capabilities: {
      catalogSearch: { tested: false, accessible: false },
      productIdentification: { tested: false, accessible: false },
      variants: { tested: false, accessible: false },
      gtinLookup: { tested: false, accessible: false },
      marketPricing: { tested: false, accessible: false },
      highestBids: { tested: false, accessible: false },
      lowestAsks: { tested: false, accessible: false },
      sellFaster: { tested: false, accessible: false },
      earnMore: { tested: false, accessible: false },
      historicalSales: { tested: false, accessible: false },
      categoryCoverage: { tested: false, accessible: false },
    },
    probes: [],
    notes: [],
  };

  if (!areStockXCredentialsConfigured()) {
    report.notes.push(
      'StockX client ID, client secret, and API key are not all configured. Live API probes were not executed.'
    );
    report.finishedAt = new Date().toISOString();
    return report;
  }

  if (!connection.connected) {
    report.notes.push(
      'Founder StockX OAuth is not connected. Complete founder authorization before live catalog probes.'
    );
    report.finishedAt = new Date().toISOString();
    return report;
  }

  const search = await pacedStockXGet('/catalog/search', {
    query: 'Jordan 1',
    pageNumber: 1,
    pageSize: 5,
  });
  const products = Array.isArray(search.data?.products) ? search.data.products : [];
  const firstProduct = summarizeProduct(products[0]);
  const searchClassified = classifyStockXResult(search.status, search.data);
  report.capabilities.catalogSearch = {
    tested: true,
    accessible: search.ok,
    httpStatus: search.status,
    resultCount: Number(search.data?.count || products.length || 0),
    sample: firstProduct,
    errorClass: search.ok ? null : searchClassified.class,
    error: search.ok ? null : searchClassified.message,
  };
  report.probes.push(probeRecord('catalog_search', '/catalog/search', search));

  if (!search.ok || !firstProduct?.productId) {
    report.notes.push('Catalog search did not return a product ID, so downstream probes were skipped.');
    report.finishedAt = new Date().toISOString();
    return report;
  }

  const productId = firstProduct.productId;
  const product = await pacedStockXGet(`/catalog/products/${encodeURIComponent(productId)}`);
  report.capabilities.productIdentification = {
    tested: true,
    accessible: product.ok,
    httpStatus: product.status,
    product: summarizeProduct(product.data) || firstProduct,
    errorClass: product.ok ? null : classifyStockXResult(product.status, product.data).class,
    error: product.ok ? null : classifyStockXResult(product.status, product.data).message,
  };
  report.probes.push(probeRecord('product_identification', `/catalog/products/${productId}`, product));

  const variants = await pacedStockXGet(`/catalog/products/${encodeURIComponent(productId)}/variants`);
  const variantRows = Array.isArray(variants.data)
    ? variants.data
    : Array.isArray(variants.data?.variants)
      ? variants.data.variants
      : [];
  const preferredVariant = pickPreferredVariants(variantRows, 1)[0] || variantRows[0] || null;
  const variantId = variantIdOf(preferredVariant);
  const firstGtin = preferredVariant?.gtins?.[0]?.identifier || preferredVariant?.gtin || variantRows[0]?.gtins?.[0]?.identifier || null;
  report.capabilities.variants = {
    tested: true,
    accessible: variants.ok,
    httpStatus: variants.status,
    variantCount: variantRows.length,
    sampleVariantId: variantId,
    sampleSize: variantSize(preferredVariant),
    errorClass: variants.ok ? null : classifyStockXResult(variants.status, variants.data).class,
    error: variants.ok ? null : classifyStockXResult(variants.status, variants.data).message,
  };
  report.probes.push(probeRecord('variants', `/catalog/products/${productId}/variants`, variants));

  if (variantId) {
    const variant = await pacedStockXGet(
      `/catalog/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`
    );
    report.probes.push(
      probeRecord('variant_identification', `/catalog/products/${productId}/variants/${variantId}`, variant)
    );
  }

  if (firstGtin) {
    const gtin = await pacedStockXGet(`/catalog/products/variants/gtins/${encodeURIComponent(firstGtin)}`);
    report.capabilities.gtinLookup = {
      tested: true,
      accessible: gtin.ok,
      httpStatus: gtin.status,
      matchedProductId: gtin.data?.productId || null,
      matchedVariantId: gtin.data?.variantId || null,
      errorClass: gtin.ok ? null : classifyStockXResult(gtin.status, gtin.data).class,
      error: gtin.ok ? null : classifyStockXResult(gtin.status, gtin.data).message,
    };
    report.probes.push(probeRecord('gtin_lookup', `/catalog/products/variants/gtins/${firstGtin}`, gtin));
  } else {
    report.capabilities.gtinLookup = {
      tested: false,
      accessible: false,
      reason: 'No GTIN was present on the sampled variant.',
    };
  }

  const productMarket = await pacedStockXGet(
    `/catalog/products/${encodeURIComponent(productId)}/market-data`,
    { currencyCode: 'USD' }
  );
  const productMarketSummary = summarizeMarket(productMarket.data);
  const productMarketClassified = classifyStockXResult(productMarket.status, productMarket.data);
  report.capabilities.marketPricing = {
    tested: true,
    accessible: productMarket.ok,
    httpStatus: productMarket.status,
    errorClass: productMarket.ok ? null : productMarketClassified.class,
    error: productMarket.ok ? null : productMarketClassified.message,
    productLevel: productMarketSummary,
  };
  report.probes.push(
    probeRecord('product_market_data', `/catalog/products/${productId}/market-data`, productMarket)
  );

  let variantMarketSummary = { received: false, fields: {} };
  if (variantId) {
    const variantMarket = await pacedStockXGet(
      `/catalog/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/market-data`,
      { currencyCode: 'USD' }
    );
    variantMarketSummary = summarizeMarket(variantMarket.data);
    const variantMarketClassified = classifyStockXResult(variantMarket.status, variantMarket.data);
    report.capabilities.marketPricing.variantLevel = variantMarketSummary;
    report.capabilities.marketPricing.accessible =
      report.capabilities.marketPricing.accessible || variantMarket.ok;
    if (!variantMarket.ok && !report.capabilities.marketPricing.error) {
      report.capabilities.marketPricing.errorClass = variantMarketClassified.class;
      report.capabilities.marketPricing.error = variantMarketClassified.message;
      report.capabilities.marketPricing.httpStatus = variantMarket.status;
    }
    report.probes.push(
      probeRecord(
        'variant_market_data',
        `/catalog/products/${productId}/variants/${variantId}/market-data`,
        variantMarket
      )
    );
  }

  const skipAdditionalMarketSamples =
    report.capabilities.marketPricing.errorClass === 'account_setup_required';
  const marketSample = skipAdditionalMarketSamples
    ? { samples: [], fieldFlags: {} }
    : await runMarketSampleAudit();
  if (skipAdditionalMarketSamples) {
    report.notes.push(
      'Additional market-data samples were skipped after StockX returned an account-setup error.'
    );
  }
  report.marketSamples = marketSample.samples;
  const marketFields = {
    lowestAskAmount: false,
    highestBidAmount: false,
    sellFasterAmount: false,
    earnMoreAmount: false,
    flexLowestAskAmount: false,
  };
  mergeFieldFlags(marketFields, productMarketSummary);
  mergeFieldFlags(marketFields, variantMarketSummary);
  mergeFieldFlags(marketFields, { fields: marketSample.fieldFlags });

  const sampleAccessible = marketSample.samples.some(
    (row) => row.productMarket?.accessible || row.variantSamples?.some((variant) => variant.accessible)
  );
  report.capabilities.marketPricing.accessible =
    report.capabilities.marketPricing.accessible || sampleAccessible;
  if (!report.capabilities.marketPricing.accessible) {
    const failedSample = marketSample.samples.find((row) => row.productMarket?.error || row.error);
    if (failedSample) {
      report.capabilities.marketPricing.errorClass =
        failedSample.productMarket?.errorClass || failedSample.errorClass || report.capabilities.marketPricing.errorClass;
      report.capabilities.marketPricing.error =
        failedSample.productMarket?.error || failedSample.error || report.capabilities.marketPricing.error;
    }
    if (report.capabilities.marketPricing.error) {
      report.notes.push(
        `Market pricing probe failed (${report.capabilities.marketPricing.errorClass || 'error'}): ${report.capabilities.marketPricing.error}`
      );
    }
  }

  report.capabilities.highestBids = {
    tested: true,
    accessible: Boolean(marketFields.highestBidAmount),
  };
  report.capabilities.lowestAsks = {
    tested: true,
    accessible: Boolean(marketFields.lowestAskAmount),
  };
  report.capabilities.sellFaster = {
    tested: true,
    accessible: Boolean(marketFields.sellFasterAmount),
  };
  report.capabilities.earnMore = {
    tested: true,
    accessible: Boolean(marketFields.earnMoreAmount),
  };

  const historical = [];
  for (const probe of HISTORICAL_PROBES) {
    if (probe.pathTemplate && (!productId || (probe.pathTemplate.includes('{variantId}') && !variantId))) {
      historical.push({
        name: probe.name,
        accessible: false,
        skipped: true,
        reason: 'Required product or variant ID was unavailable.',
      });
      continue;
    }
    const path = probe.path || fillTemplate(probe.pathTemplate, { productId, variantId });
    const result = await probeGet(probe.name, path, probe.params);
    historical.push(result);
    report.probes.push(result);
  }
  const sellerHistory = historical.find((row) => row.name === 'seller_order_history');
  const publicSales = historical.filter((row) => row.name !== 'seller_order_history');
  report.capabilities.historicalSales = {
    tested: true,
    accessible: publicSales.some((row) => row.accessible),
    publicMarketSalesHistory: publicSales.some((row) => row.accessible),
    sellerOrderHistoryLastSixMonths: Boolean(sellerHistory?.accessible),
    probes: historical,
    note:
      'Documented StockX historical data is seller order history for the last six months. Public market sales-history endpoints were probed and reported by HTTP status only.',
  };

  const categories = [];
  for (const probe of CATEGORY_PROBES) {
    const result = await pacedStockXGet('/catalog/search', {
      query: probe.query,
      pageNumber: 1,
      pageSize: 3,
    });
    const rows = Array.isArray(result.data?.products) ? result.data.products : [];
    const types = [...new Set(rows.map((row) => row.productType).filter(Boolean))];
    categories.push({
      category: probe.category,
      query: probe.query,
      httpStatus: result.status,
      accessible: result.ok,
      resultCount: Number(result.data?.count || rows.length || 0),
      productTypes: types,
      sample: summarizeProduct(rows[0]),
      errorClass: result.ok ? null : classifyStockXResult(result.status, result.data).class,
      error: result.ok ? null : classifyStockXResult(result.status, result.data).message,
    });
  }
  report.capabilities.categoryCoverage = {
    tested: true,
    accessible: categories.some((row) => row.accessible && row.resultCount > 0),
    categories,
  };

  report.notes.push('Live market amounts in this report are probe output only and are not archived.');
  report.notes.push('Market-data requests are paced to respect StockX rate limits.');
  report.finishedAt = new Date().toISOString();
  return report;
}

module.exports = {
  CATEGORY_PROBES,
  HISTORICAL_PROBES,
  MARKET_SAMPLE_PRODUCTS,
  classifyStockXResult,
  resolveMarketAmounts,
  runStockXCapabilityAudit,
  summarizeErrorBody,
  summarizeMarket,
};
