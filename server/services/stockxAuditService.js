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

function fieldPresence(obj, fields) {
  const source = obj && typeof obj === 'object' ? obj : {};
  const present = {};
  for (const field of fields) {
    present[field] = Object.prototype.hasOwnProperty.call(source, field) && source[field] != null;
  }
  return present;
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

function summarizeMarket(payload) {
  const rows = Array.isArray(payload) ? payload : payload ? [payload] : [];
  const row = rows.find((item) => item && typeof item === 'object') || null;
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
  for (const item of rows) {
    const present = fieldPresence(item, Object.keys(fields));
    for (const key of Object.keys(fields)) {
      fields[key] = fields[key] || present[key];
    }
  }
  return {
    received: true,
    variantCount: rows.length,
    productId: row.productId || null,
    variantId: row.variantId || null,
    currencyCode: row.currencyCode || null,
    fields,
    liveProbe: {
      lowestAskAmount: row.lowestAskAmount ?? null,
      highestBidAmount: row.highestBidAmount ?? null,
      sellFasterAmount: row.sellFasterAmount ?? null,
      earnMoreAmount: row.earnMoreAmount ?? null,
    },
  };
}

function fillTemplate(template, values) {
  return String(template)
    .replace('{productId}', encodeURIComponent(values.productId || ''))
    .replace('{variantId}', encodeURIComponent(values.variantId || ''));
}

async function probeGet(name, path, params) {
  try {
    const result = await stockxGet(path, { params });
    return {
      name,
      path,
      httpStatus: result.status,
      accessible: result.ok,
      error: result.ok ? null : summarizeErrorBody(result.data),
    };
  } catch (err) {
    return {
      name,
      path,
      httpStatus: err?.status || null,
      accessible: false,
      error: err?.code || err?.message || 'request_failed',
    };
  }
}

function summarizeErrorBody(data) {
  if (!data) return null;
  if (typeof data === 'string') return data.slice(0, 180);
  return data.message || data.error || data.statusCode || 'request_failed';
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

  const search = await stockxGet('/catalog/search', {
    params: { query: 'Jordan 1', pageNumber: 1, pageSize: 5 },
  });
  const products = Array.isArray(search.data?.products) ? search.data.products : [];
  const firstProduct = summarizeProduct(products[0]);
  report.capabilities.catalogSearch = {
    tested: true,
    accessible: search.ok,
    httpStatus: search.status,
    resultCount: Number(search.data?.count || products.length || 0),
    sample: firstProduct,
  };
  report.probes.push({
    name: 'catalog_search',
    path: '/catalog/search',
    httpStatus: search.status,
    accessible: search.ok,
  });

  if (!search.ok || !firstProduct?.productId) {
    report.notes.push('Catalog search did not return a product ID, so downstream probes were skipped.');
    report.finishedAt = new Date().toISOString();
    return report;
  }

  const productId = firstProduct.productId;
  const product = await stockxGet(`/catalog/products/${encodeURIComponent(productId)}`);
  report.capabilities.productIdentification = {
    tested: true,
    accessible: product.ok,
    httpStatus: product.status,
    product: summarizeProduct(product.data) || firstProduct,
  };
  report.probes.push({
    name: 'product_identification',
    path: `/catalog/products/${productId}`,
    httpStatus: product.status,
    accessible: product.ok,
  });

  const variants = await stockxGet(`/catalog/products/${encodeURIComponent(productId)}/variants`);
  const variantRows = Array.isArray(variants.data)
    ? variants.data
    : Array.isArray(variants.data?.variants)
      ? variants.data.variants
      : [];
  const firstVariant = variantRows[0] || null;
  const variantId = firstVariant?.variantId || firstVariant?.id || null;
  const firstGtin = firstVariant?.gtins?.[0]?.identifier || firstVariant?.gtin || null;
  report.capabilities.variants = {
    tested: true,
    accessible: variants.ok,
    httpStatus: variants.status,
    variantCount: variantRows.length,
    sampleVariantId: variantId,
    sampleSize: firstVariant?.variantValue || firstVariant?.size || null,
  };
  report.probes.push({
    name: 'variants',
    path: `/catalog/products/${productId}/variants`,
    httpStatus: variants.status,
    accessible: variants.ok,
  });

  if (variantId) {
    const variant = await stockxGet(
      `/catalog/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}`
    );
    report.probes.push({
      name: 'variant_identification',
      path: `/catalog/products/${productId}/variants/${variantId}`,
      httpStatus: variant.status,
      accessible: variant.ok,
    });
  }

  if (firstGtin) {
    const gtin = await stockxGet(`/catalog/products/variants/gtins/${encodeURIComponent(firstGtin)}`);
    report.capabilities.gtinLookup = {
      tested: true,
      accessible: gtin.ok,
      httpStatus: gtin.status,
      matchedProductId: gtin.data?.productId || null,
      matchedVariantId: gtin.data?.variantId || null,
    };
    report.probes.push({
      name: 'gtin_lookup',
      path: `/catalog/products/variants/gtins/${firstGtin}`,
      httpStatus: gtin.status,
      accessible: gtin.ok,
    });
  } else {
    report.capabilities.gtinLookup = {
      tested: false,
      accessible: false,
      reason: 'No GTIN was present on the sampled variant.',
    };
  }

  const productMarket = await stockxGet(
    `/catalog/products/${encodeURIComponent(productId)}/market-data`,
    { params: { currencyCode: 'USD' } }
  );
  const productMarketSummary = summarizeMarket(productMarket.data);
  report.capabilities.marketPricing = {
    tested: true,
    accessible: productMarket.ok,
    httpStatus: productMarket.status,
    productLevel: productMarketSummary,
  };
  report.probes.push({
    name: 'product_market_data',
    path: `/catalog/products/${productId}/market-data`,
    httpStatus: productMarket.status,
    accessible: productMarket.ok,
  });

  let variantMarketSummary = { received: false, fields: {} };
  if (variantId) {
    const variantMarket = await stockxGet(
      `/catalog/products/${encodeURIComponent(productId)}/variants/${encodeURIComponent(variantId)}/market-data`,
      { params: { currencyCode: 'USD' } }
    );
    variantMarketSummary = summarizeMarket(variantMarket.data);
    report.capabilities.marketPricing.variantLevel = variantMarketSummary;
    report.capabilities.marketPricing.accessible =
      report.capabilities.marketPricing.accessible || variantMarket.ok;
    report.probes.push({
      name: 'variant_market_data',
      path: `/catalog/products/${productId}/variants/${variantId}/market-data`,
      httpStatus: variantMarket.status,
      accessible: variantMarket.ok,
    });
  }

  const marketFields = {
    ...(productMarketSummary.fields || {}),
    ...(variantMarketSummary.fields || {}),
  };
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
    const result = await stockxGet('/catalog/search', {
      params: { query: probe.query, pageNumber: 1, pageSize: 3 },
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
    });
  }
  report.capabilities.categoryCoverage = {
    tested: true,
    accessible: categories.some((row) => row.accessible && row.resultCount > 0),
    categories,
  };

  report.notes.push('Live market amounts in this report are probe output only and are not archived.');
  report.finishedAt = new Date().toISOString();
  return report;
}

module.exports = {
  CATEGORY_PROBES,
  HISTORICAL_PROBES,
  runStockXCapabilityAudit,
  summarizeMarket,
};
