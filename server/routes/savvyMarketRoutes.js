/**
 * Savvy Scout Market Discovery HTTP API.
 * Disabled by default. Search, jobs, and entity reads require the same JWT
 * auth as the existing market-value routes.
 */

const express = require('express');
const Joi = require('joi');
const auth = require('../middleware/auth');
const { requireAdminAccess } = require('../middleware/requireRole');
const { validateRequest } = require('../middleware/validateRequest');
const { marketValueLimiter } = require('../middleware/rateLimits');
const {
  isSavvyMarketDiscoveryEnabled,
  isMarketDiscoveryAdminSurface,
  getSavvyMarketFlagState,
  setSavvyMarketDiscoveryRuntimeEnabled,
  isSavvyMarketWorkerEnabled,
} = require('../config/savvyMarketDiscoveryConfig');
const { createMongoMarketStore } = require('../services/savvyMarket/mongoMarketStore');
const { searchMarket, getJobView, buildAdminDiagnostics } = require('../services/savvyMarket/marketSearchService');
const { publicProviderStatus, resolveLiveProvider } = require('../services/savvyMarket/webResearchProvider');
const { buildComparison } = require('../services/savvyMarket/comparisonPresenter');
const { discoverCollectorMoves } = require('../services/savvyMarket/collectorIntelligence/collectorDiscoveryService');
const { describeSourceGaps } = require('../services/savvyMarket/collectorIntelligence/sourceGaps');
const { DISCOVERY_MODES, COLLECTOR_CATEGORIES } = require('../services/savvyMarket/collectorIntelligence/constants');
const { createMemoryMarketStore } = require('../services/savvyMarket/memoryMarketStore');
const { describeMarketDatabase, marketDatabaseGuard } = require('../services/savvyMarket/marketConnection');
const scoutIntelligence = require('../lib/scoutIntelligence');

const router = express.Router();
const store = createMongoMarketStore();

const searchSchema = Joi.object({
  query: Joi.string().trim().min(1).max(200).required(),
  region: Joi.string().trim().max(8).allow('').optional(),
  locale: Joi.string().trim().max(16).allow('').optional(),
  checkIn: Joi.string().isoDate().optional(),
  checkOut: Joi.string().isoDate().optional(),
  occupancy: Joi.number().integer().min(1).max(16).optional(),
  forceRefresh: Joi.boolean().optional(),
});

const reportSchema = Joi.object({
  query: Joi.string().trim().max(200).allow('').optional(),
  jobId: Joi.string().trim().max(64).allow('').optional(),
  note: Joi.string().trim().min(3).max(500).required(),
});

const flagSchema = Joi.object({
  enabled: Joi.boolean().required(),
});

const couponIntelSchema = Joi.object({
  listPrice: Joi.number().positive().required(),
  shipping: Joi.number().min(0).optional(),
  tax: Joi.number().min(0).optional(),
  customerEligible: Joi.boolean().optional(),
  coupon: Joi.object({
    code: Joi.string().max(64).optional(),
    percentOff: Joi.number().min(0).max(100).optional(),
    fixedDiscount: Joi.number().min(0).optional(),
    maxDiscount: Joi.number().min(0).optional(),
    minimumPurchase: Joi.number().min(0).optional(),
    expiresAt: Joi.string().isoDate().optional(),
    accountSpecific: Joi.boolean().optional(),
    verificationStatus: Joi.string()
      .valid('verified', 'conditional', 'unverified', 'unavailable')
      .optional(),
    sourceUrl: Joi.string().uri().max(500).optional(),
    lastVerifiedAt: Joi.string().isoDate().optional(),
  }).optional(),
});

const resellIntelSchema = Joi.object({
  listing: Joi.object().unknown(true).optional(),
  listPrice: Joi.number().positive().optional(),
  shipping: Joi.number().min(0).optional(),
  sellChannelId: Joi.string().max(40).optional(),
  outboundShipping: Joi.number().min(0).optional(),
  packaging: Joi.number().min(0).optional(),
  insurance: Joi.number().min(0).optional(),
  otherExpenses: Joi.number().min(0).optional(),
  targetProfit: Joi.number().optional(),
  targetRoiPercent: Joi.number().optional(),
  mode: Joi.string().valid('quick_flip', 'buy_enjoy_resell', 'hold_value').optional(),
});

const itemIntelSchema = Joi.object({
  listing: Joi.object().unknown(true).required(),
  entity: Joi.object().unknown(true).optional(),
});

const collectorDiscoverSchema = Joi.object({
  mode: Joi.string()
    .valid(...DISCOVERY_MODES)
    .optional(),
  preferences: Joi.object({
    categories: Joi.array()
      .items(Joi.string().valid(...COLLECTOR_CATEGORIES))
      .max(10)
      .optional(),
    brands: Joi.array().items(Joi.string().trim().max(40)).max(20).optional(),
  }).optional(),
});

function requireEnabled(req, res, next) {
  if (!isSavvyMarketDiscoveryEnabled()) {
    return res.status(404).json({
      success: false,
      code: 'market_discovery_disabled',
      message: 'Savvy Scout Market Discovery is disabled.',
    });
  }
  return next();
}

router.get('/status', (req, res) => {
  const flags = getSavvyMarketFlagState();
  const database = describeMarketDatabase();
  res.set('Cache-Control', 'no-store');
  res.json({
    enabled: flags.enabled,
    workerEnabled: flags.workerEnabled,
    schedulerEnabled: flags.schedulerEnabled,
    databaseConfigured: database.ok,
    databaseCode: database.code,
    databaseName: database.ok ? database.databaseName : null,
  });
});

router.use(auth);
router.use(marketValueLimiter);

router.post('/intelligence/coupon', validateRequest(couponIntelSchema), (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    result: scoutIntelligence.computeCouponAcquisition(req.body),
    dataSource: req.body.coupon ? 'user_supplied_or_api' : 'listing_price_only',
  });
});

router.post('/intelligence/resell', validateRequest(resellIntelSchema), (req, res) => {
  const mode = req.body.mode || 'quick_flip';
  let result;
  if (mode === 'buy_enjoy_resell') result = scoutIntelligence.analyzeBuyEnjoyResell(req.body);
  else if (mode === 'hold_value') result = scoutIntelligence.analyzeHoldValue(req.body);
  else result = scoutIntelligence.analyzeQuickFlip(req.body);
  res.set('Cache-Control', 'no-store');
  res.json({ success: true, mode, result });
});

router.post('/intelligence/item', validateRequest(itemIntelSchema), (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({
    success: true,
    intelligence: scoutIntelligence.buildItemIntelligence(req.body),
  });
});

router.post('/intelligence/research', requireEnabled, marketDatabaseGuard, validateRequest(searchSchema), async (req, res, next) => {
  try {
    const result = await searchMarket(req.body, {
      store,
      provider: resolveLiveProvider(),
      workerRunning: isSavvyMarketWorkerEnabled(),
      runInline: false,
      allowFixtures: false,
    });
    const body = result.body || {};
    const comparison = body.comparison || null;
    const topOffer = comparison?.offers?.[0] || comparison?.verifiedOffers?.[0];
    const fair = comparison?.valuation?.profiles?.fairMarket || comparison?.valuation;
    const listing = topOffer
      ? {
          title: body.entity?.canonicalName || req.body.query,
          buyNowPrice: topOffer.price,
          marketValue: fair?.estimate ?? fair?.amount,
          marketConfidence: fair?.confidence,
          marketEvidenceType: fair?.evidenceType,
        }
      : { title: req.body.query };
    const intelligence = scoutIntelligence.buildItemIntelligence({
      listing,
      entity: body.entity || null,
    });
    res.status(result.httpStatus).json({
      ...body,
      itemIntelligence: intelligence,
      researchNote: topOffer
        ? 'Item intelligence merged with Market Discovery job results.'
        : 'Discovery in progress or insufficient offers — intelligence uses query stub until refresh completes.',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/search', requireEnabled, marketDatabaseGuard, validateRequest(searchSchema), async (req, res, next) => {
  try {
    const result = await searchMarket(req.body, {
      store,
      provider: resolveLiveProvider(),
      workerRunning: isSavvyMarketWorkerEnabled(),
      runInline: false,
      allowFixtures: false,
    });
    res.status(result.httpStatus).json(result.body);
  } catch (err) {
    next(err);
  }
});

router.get('/jobs/:id', requireEnabled, marketDatabaseGuard, async (req, res, next) => {
  try {
    const view = await getJobView(store, req.params.id);
    if (!view) return res.status(404).json({ success: false, message: 'Research job not found.' });
    res.json({ success: true, ...view });
  } catch (err) {
    next(err);
  }
});

router.get('/entities/:id', requireEnabled, marketDatabaseGuard, async (req, res, next) => {
  try {
    const entity = await store.getEntity(req.params.id);
    if (!entity) return res.status(404).json({ success: false, message: 'Market entity not found.' });
    res.json({ success: true, entity });
  } catch (err) {
    next(err);
  }
});

router.get('/entities/:id/comparisons', requireEnabled, marketDatabaseGuard, async (req, res, next) => {
  try {
    const entity = await store.getEntity(req.params.id);
    if (!entity) return res.status(404).json({ success: false, message: 'Market entity not found.' });
    const comparison = await buildComparison(store, entity);
    res.json({ success: true, comparison });
  } catch (err) {
    next(err);
  }
});

router.get('/entities/:id/history', requireEnabled, marketDatabaseGuard, async (req, res, next) => {
  try {
    const entity = await store.getEntity(req.params.id);
    if (!entity) return res.status(404).json({ success: false, message: 'Market entity not found.' });
    const snapshots = await store.listSnapshots(entity.id);
    const observations = await store.listObservations(entity.id);
    res.json({
      success: true,
      entityId: entity.id,
      snapshots,
      observations,
      note: 'Snapshots are append-only. A refresh adds a record and leaves earlier ones in place.',
    });
  } catch (err) {
    next(err);
  }
});

router.post('/collector/discover', requireEnabled, marketDatabaseGuard, validateRequest(collectorDiscoverSchema), async (req, res, next) => {
  try {
    const result = await discoverCollectorMoves(
      {
        mode: req.body.mode,
        preferences: req.body.preferences,
      },
      { store, allowFixtures: false }
    );
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/report', requireEnabled, marketDatabaseGuard, validateRequest(reportSchema), async (req, res, next) => {
  try {
    const issue = await store.insertIssue({
      query: req.body.query,
      jobId: req.body.jobId,
      note: req.body.note,
    });
    res.status(201).json({ success: true, id: issue.id });
  } catch (err) {
    next(err);
  }
});

router.use('/admin', requireAdminAccess(), (req, res, next) => {
  if (!isMarketDiscoveryAdminSurface()) {
    return res.status(404).json({ success: false, message: 'Market Discovery admin is available in beta only.' });
  }
  return next();
});

router.get('/admin/diagnostics', marketDatabaseGuard, async (req, res, next) => {
  try {
    const diagnostics = await buildAdminDiagnostics(store, {
      query: req.query.query,
      jobId: req.query.jobId,
    });
    res.json({
      success: true,
      flags: getSavvyMarketFlagState(),
      provider: publicProviderStatus(resolveLiveProvider()),
      diagnostics,
    });
  } catch (err) {
    next(err);
  }
});

router.post('/admin/refresh', requireEnabled, marketDatabaseGuard, validateRequest(searchSchema), async (req, res, next) => {
  try {
    const result = await searchMarket({ ...req.body, forceRefresh: true }, {
      store,
      provider: resolveLiveProvider(),
      workerRunning: isSavvyMarketWorkerEnabled(),
      runInline: false,
      allowFixtures: false,
    });
    res.status(result.httpStatus).json(result.body);
  } catch (err) {
    next(err);
  }
});

router.get('/admin/collector/sources', (req, res) => {
  res.json({
    success: true,
    liveMarketDiscovery: false,
    sources: describeSourceGaps(),
  });
});

router.get('/admin/collector/sample', async (req, res, next) => {
  try {
    const mode = DISCOVERY_MODES.includes(req.query.mode) ? req.query.mode : 'personalized_collector_finds';
    const sampleStore = createMemoryMarketStore();
    const result = await discoverCollectorMoves(
      { mode },
      { store: sampleStore, allowFixtures: true }
    );
    res.set('Cache-Control', 'no-store');
    res.json(result);
  } catch (err) {
    next(err);
  }
});

router.post('/admin/flag', validateRequest(flagSchema), async (req, res, next) => {
  try {
    const flags = setSavvyMarketDiscoveryRuntimeEnabled(req.body.enabled);
    res.json({
      success: true,
      flags,
      message: 'Process-local flag updated. It resets on restart and does not deploy the feature.',
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
