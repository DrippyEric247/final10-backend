// top (already there)
const path = require('path');

// Process crash hooks FIRST — before any code that can throw or exit.
const { logProcessCrash } = require('./services/structuredLog');

process.on('uncaughtException', (err) => {
  logProcessCrash('PROCESS_UNCAUGHT_EXCEPTION', err);
  console.error('[startup] uncaughtException — process may be unstable:', err?.message);
  if (process.env.NODE_ENV === 'production') {
    setTimeout(() => process.exit(1), 300);
  }
});
process.on('unhandledRejection', (reason) => {
  const e =
    reason instanceof Error ? reason : new Error(typeof reason === 'string' ? reason : JSON.stringify(reason));
  logProcessCrash('PROCESS_UNHANDLED_REJECTION', e);
  console.error('[startup] unhandledRejection:', e.message);
});

// Load .env only when not in production
if (process.env.NODE_ENV !== 'production') {
  // eslint-disable-next-line global-require
  require('dotenv').config({ path: path.join(__dirname, '.env') });
}

const { validateCoreEnv, printSecurityStartupReport, isProduction } = require('./config/envValidation');
console.log(`[startup] boot phase=env_validation NODE_ENV=${process.env.NODE_ENV || 'undefined'} PORT=${process.env.PORT || '(default 8080)'}`);
validateCoreEnv();
const { logBestBuyStartupConfig } = require('./config/bestBuyConfig');
logBestBuyStartupConfig();
const { logStockXStartupConfig } = require('./config/stockxConfig');
logStockXStartupConfig();

const express = require('express');
const { requestTelemetry } = require('./middleware/requestTelemetry');
const { requestIdMiddleware } = require('./middleware/requestId');
const mongoose = require('mongoose');
const compression = require('compression');
const cron = require('node-cron');
const rateLimit = require('express-rate-limit');
const AuctionAggregator = require('./services/AuctionAggregator');
const {
  securityHeaders,
  cacheControl,
  cookieSecurity,
  createCorsMiddleware,
  createOptionsPreflightMiddleware,
  logCorsStartup,
  buildCorsDiagnosticReport,
  rateLimitConfig,
  cspConfig,
} = require('./middleware/security');
// SavvyShield Proactive Investigation System
// Only starts when activated by superadmin through dashboard
const shieldProactiveInvestigation = require('./services/shieldProactiveInvestigation');



const app = express();

/** Last production boot E2E verify snapshot (for /api/health diagnostics). */
let lastBootAlertE2e = null;

// --- Trust Proxy (for rate limiting behind reverse proxies) ---
app.set('trust proxy', 1);

// --- CORS + OPTIONS preflight (before rate limits, security headers, and all /api routes) ---
const optionsPreflight = createOptionsPreflightMiddleware();
const corsMiddleware = createCorsMiddleware();
app.use(optionsPreflight);
app.use(corsMiddleware);
app.options(/.*/, optionsPreflight);
logCorsStartup();

const PORT = Number(process.env.PORT) || 8080;
const { logStartupSuccess } = require('./lib/startupBanner');

/** Fast liveness — returns immediately (Railway / load balancer probes). */
const { getServerCommitSha } = require('./lib/deploySha');

function buildLivenessPayload() {
  const { isMongoReady } = require('./lib/mongoBoot');
  const gitCommitSha = getServerCommitSha();
  return {
    ok: true,
    live: true,
    mongoReady: isMongoReady(),
    uptimeSec: Math.round(process.uptime()),
    ts: new Date().toISOString(),
    ...(gitCommitSha ? { gitCommitSha } : {}),
  };
}

app.get('/api/health', (_req, res) => {
  res.status(200).json(buildLivenessPayload());
});

app.get('/health', (_req, res) => {
  res.status(200).json(buildLivenessPayload());
});

app.get('/api/cors/diagnostic', (req, res) => {
  const { getServerCommitSha } = require('./lib/deploySha');
  res.status(200).json({
    backendHost: req.get('host') || null,
    serverCommitSha: getServerCommitSha() || null,
    ...buildCorsDiagnosticReport(req.headers.origin),
  });
});

console.log(`[startup] boot phase=early_listen port=${PORT} host=0.0.0.0`);
const server = app.listen(PORT, '0.0.0.0', () => {
  logStartupSuccess({ port: PORT, mongoReady: false, phase: 'early_listen' });
});

server.on('error', (err) => {
  logProcessCrash('HTTP_LISTEN_FAILURE', err);
  console.error(`[startup] app.listen failed on port ${PORT}:`, err?.message);
  process.exit(1);
});

// --- Compression Middleware (apply early) ---
app.use(compression({
  level: 6, // Compression level (1-9, 6 is good balance)
  threshold: 1024, // Only compress responses > 1KB
  filter: (req, res) => {
    // Don't compress if the request includes a no-transform directive
    if (req.headers['cache-control'] && req.headers['cache-control'].includes('no-transform')) {
      return false;
    }
    // Use compression
    return compression.filter(req, res);
  }
}));

// --- Security Middleware (apply first) ---
app.use(securityHeaders);
app.use(cacheControl);
app.use(cookieSecurity);

// Email template images (hero banners, logos) — served at /assets/*
app.use(
  '/assets',
  express.static(path.join(__dirname, 'static/assets'), {
    maxAge: process.env.NODE_ENV === 'production' ? '365d' : 0,
    fallthrough: true,
  })
);

// --- Rate Limiting (skip OPTIONS + telemetry ingest) ---
const { isAuthMeRequest, globalApiDistributedLimiter } = require('./middleware/rateLimits');
const { rateLimitSkipDev } = require('./lib/rateLimitDevBypass');
const { isBetaMode, getRouteRateCaps } = require('./config/betaMode');
const { rolloverPendingSeasons, ensureCurrentSeason } = require('./services/scoutFlightChampionshipService');

const limiter = rateLimit({
  ...rateLimitConfig,
  max: () => getRouteRateCaps().globalApi,
  message: isBetaMode()
    ? {
        code: 'MARKETPLACE_BUSY',
        message: 'Savvy Scout is updating — please try again shortly.',
      }
    : rateLimitConfig.message,
  skip: (req) =>
    req.method === 'OPTIONS' ||
    req.path === '/health' ||
    req.path.startsWith('/health/') ||
    req.path === '/api/health' ||
    req.path.startsWith('/api/health/') ||
    req.path === '/api/cors/diagnostic' ||
    req.path.startsWith('/analytics') ||
    isAuthMeRequest(req) ||
    rateLimitSkipDev(req),
});
app.use('/api/', (req, res, next) => {
  globalApiDistributedLimiter(req, res, (err) => {
    if (err) return next(err);
    return limiter(req, res, next);
  });
});

const { stripeWebhookHandler } = require('./routes/stripeWebhook');

app.post(
  '/api/payments/webhook',
  express.raw({ type: 'application/json' }),
  (req, res, next) => {
    Promise.resolve(stripeWebhookHandler(req, res)).catch(next);
  }
);

// --- BODY PARSERS (must be before routes) ---
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(requestIdMiddleware);
app.use(requestTelemetry);

// --- Routes
const configRoutes      = require('./routes/config');
const pointsRoutes      = require('./routes/points');
const leaderboardRoutes = require('./routes/leaderboard');
const authRoutes        = require('./routes/auth');
const auctionRoutes     = require('./routes/auctions');
const scannerRoutes     = require('./routes/scanner');
const feedRoutes        = require('./routes/feed');
const userRoutes        = require('./routes/users');
const levelRoutes       = require('./routes/levels');
const paymentRoutes     = require('./routes/payments');
const localDealsRoutes  = require('./routes/localDeals');
const communityRoutes   = require('./routes/community');
const alertsRoutes      = require('./routes/alerts');
const projectAlertsRoutes = require('./routes/projectAlerts');
const buildWarsRoutes = require('./routes/buildWars');
const ebayRoutes        = require("./routes/ebay");
const ebayAuthRoutes    = require('./routes/ebayAuth');
const mcpRoutes         = require('./routes/mcp');
const promoCodeRoutes   = require('./routes/promoCodes');
const easterEggRoutes   = require('./routes/easterEggs');
const promotionRoutes   = require('./routes/promotions');
const bugReportRoutes   = require('./routes/bugReports');
const betaCommunityRoutes = require('./routes/betaCommunityFeedback');
const shieldRoutes      = require('./routes/shield');
const { router: shieldEnforcementRouter, checkShieldStatus, checkFeatureAccess } = require('./routes/shieldEnforcement');
const ownerControlRoutes = require('./routes/ownerControl');
const { requireOwnerGrantAccess } = require('./middleware/requireOwnerGrantAccess');
const { grantFoundingAccessHandler } = require('./handlers/grantFoundingAccess');
const { grantFounderAdminHandler } = require('./handlers/grantFounderAdminHandler');
const User = require('./models/User');
const { runRealAlertE2eVerify } = require('./services/alertE2eVerifyService');
const { getRecentAuditEvents } = require('./services/auditLogger');
const progressionRoutes = require('./routes/progressionRoutes');
const cosmeticRoutes = require('./routes/cosmeticRoutes');
const entitlementRoutes = require('./routes/entitlementRoutes');
const offersRoutes = require('./routes/offers');
const businessOffersRoutes = require('./routes/businessOffers');
const creatorRoutes = require('./routes/creators');
const savvyShopRoutes = require('./routes/savvyShop');
const partyRoutes = require('./routes/parties');
const subscribeRoutes = require('./routes/subscribe');
const flipRewardsRoutes = require('./routes/flipRewards');
const marketValueRoutes = require('./routes/marketValue');
const savvyMarketRoutes = require('./routes/savvyMarketRoutes');
const analyticsIngestRoutes = require('./routes/analyticsIngest');
const notificationsRoutes = require('./routes/notifications');
const { runSavvyScoutAlertScan } = require('./services/savvyScoutAlertScanner');
const {
  isSavvyScoutBackgroundScanEnabled,
  isAuctionCronRefreshEnabled,
} = require('./lib/backgroundJobFlags');
const {
  auditStartup,
  auditMongoConnect,
  auditMongoFailure,
  auditCronJob,
} = require('./services/auditLogger');

console.log('[startup] boot phase=routes_loaded');
try {
  const { verifyPerkMachineGrantHandlers } = require('./services/perkMachineHandlerCheck');
  verifyPerkMachineGrantHandlers({ failOnError: true });
  console.log('[startup] boot phase=perk_machine_handlers_ok');
} catch (handlerErr) {
  console.error('[startup] Perk Machine handler check failed:', handlerErr?.message || handlerErr);
  process.exit(1);
}

try {
  const { verifySavvyWatchHandlers } = require('./services/savvyWatchHandlerCheck');
  verifySavvyWatchHandlers({ failOnError: false });
  console.log('[startup] boot phase=savvy_watch_handlers_ok');
} catch (swErr) {
  console.warn('[startup] Savvy Watch handler check warning:', swErr?.message || swErr);
}

try {
  const { verifySavvyPredictionsHandlers } = require('./services/savvyPredictionsHandlerCheck');
  verifySavvyPredictionsHandlers({ failOnError: false });
  console.log('[startup] boot phase=savvy_predictions_handlers_ok');
} catch (spErr) {
  console.warn('[startup] Savvy Predictions handler check warning:', spErr?.message || spErr);
}

try {
  const { verifySavvyCoreHandlers } = require('./services/savvyCore/savvyCoreHandlerCheck');
  verifySavvyCoreHandlers({ failOnError: false });
  console.log('[startup] boot phase=savvy_core_handlers_ok');
} catch (scErr) {
  console.warn('[startup] Savvy Core handler check warning:', scErr?.message || scErr);
}

auditStartup({
  nodeEnv: process.env.NODE_ENV || 'development',
  port: process.env.PORT || 8080,
  savvyScoutScan: isSavvyScoutBackgroundScanEnabled(),
  auctionCron: isAuctionCronRefreshEnabled(),
});

console.log('[startup] boot phase=audit_startup');
app.use('/api/streak',      require('./routes/streakRoutes'));
app.use('/api/perk-machine', require('./routes/perkMachineRoutes'));
app.use('/api/inventory', require('./routes/inventoryRoutes'));
app.use('/api/scout-flight', require('./routes/scoutFlightRoutes'));
app.use('/api/events', require('./routes/eventsRoutes'));
app.use('/api/savvy-watch', require('./routes/savvyWatchRoutes'));
app.use('/api/savvy-predictions', require('./routes/savvyPredictionsRoutes'));
app.use('/api/savvy-core/ai', require('./routes/savvyAiGatewayRoutes'));
app.use('/api/savvy-core/market-awareness', require('./routes/savvyMarketAwarenessRoutes'));
app.use('/api/savvy-core/stockx-intelligence', require('./routes/savvyStockxIntelligenceRoutes'));
app.use('/api/savvy-core', require('./routes/savvyCoreRoutes'));
app.use('/api/savvy-core-proof', require('./routes/savvyCoreProofRoutes'));
app.use('/api/savvytrip-core', require('./routes/savvyTripCoreRoutes'));
app.use('/api/savvytrip-core-proof', require('./routes/savvyTripAppProofRoutes'));
const tripPlannerRoutes = require('./routes/tripPlannerRoutes');
app.use('/api/savvytrip/planner', tripPlannerRoutes.savvytrip);
app.use('/api/final10/trip-essentials', tripPlannerRoutes.final10);
app.use('/api/scout-support', require('./routes/scoutSupportRoutes'));
app.use('/api/eggs', require('./routes/eggExchangeRoutes'));
app.use('/api/egg-camo', require('./routes/eggCamoRoutes'));
app.use('/api/egg-keychains', require('./routes/eggKeychainRoutes'));
app.use('/api/config',      configRoutes);
app.use('/api/points',      pointsRoutes);
app.use('/api/leaderboard', leaderboardRoutes);
app.use('/api/auth',        authRoutes);
app.use('/api/auctions',    auctionRoutes);
app.use('/api/scanner',     scannerRoutes);
app.use('/api/feed',        feedRoutes);
app.use('/api/users',       userRoutes);
app.use('/api/referrals', require('./routes/referralTrackingRoutes'));
app.use('/api/admin/referrals', require('./routes/adminReferralRoutes'));
app.use('/api/deals', require('./routes/dealRewards'));
app.use('/api/deals', require('./routes/canonicalDealRoutes'));
app.use('/api/savvy', require('./routes/savvyMultiplierRoutes'));
app.use('/api/levels',      levelRoutes);
app.use('/api/payments',    paymentRoutes);
app.use('/api/local-deals', localDealsRoutes);
app.use('/api/community',   communityRoutes);
app.use('/api/beta-community', betaCommunityRoutes);
app.use('/api/founder-messages', require('./routes/founderMessageRoutes'));
app.use('/api/founding-tester', require('./routes/foundingTester'));
app.use('/api/founding-beta', require('./routes/foundingBeta'));
app.use('/api/alerts',      alertsRoutes);
app.use('/api/project-alerts', projectAlertsRoutes);
app.use('/api/build-wars', buildWarsRoutes);
app.use("/api/ebay", ebayRoutes);
app.use('/api/ebay-auth', ebayAuthRoutes);
app.use('/api/best-buy-integration', require('./routes/bestBuyIntegrationRoutes'));
app.use('/api/stockx', require('./routes/stockxRoutes'));
app.use('/api/mcp', mcpRoutes);
app.use('/api/promo-codes', promoCodeRoutes);
app.use('/api/easter-eggs', easterEggRoutes);
app.use('/api/promotions', promotionRoutes);
app.use('/api/deal-cards', require('./routes/dealCards'));
app.use('/api/bug-reports', bugReportRoutes);
app.use('/api/shield', shieldRoutes);
app.use('/final10', shieldEnforcementRouter);

// Bootstrap founding grant — registered before /api/owner router (no JWT when secret matches)
app.post(
  '/api/owner/grant-founding-access',
  requireOwnerGrantAccess,
  grantFoundingAccessHandler
);

app.post(
  '/api/owner/grant-founder-admin',
  requireOwnerGrantAccess,
  grantFounderAdminHandler
);

/** Real-path alert E2E verify — owner secret only (no JWT, no test-mode gate). */
app.post('/api/owner/verify-alert-e2e', requireOwnerGrantAccess, async (req, res) => {
  try {
    const email = String(req.body?.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ ok: false, message: 'email is required in body' });
    }
    const user = await User.findOne({ email }).select(
      'username email savvyPoints pointsBalance membershipTier isPremium subscription alertEmailOnMatch'
    );
    if (!user) {
      return res.status(404).json({ ok: false, message: `No user for ${email}` });
    }
    const result = await runRealAlertE2eVerify(user, {
      searchQuery: req.body?.searchQuery,
      maxPrice: req.body?.maxPrice,
      limit: req.body?.limit,
    });
    return res.status(result.ok ? 200 : 422).json({
      ...result,
      via: 'owner-grant-secret',
      auditRecent: {
        emailDelivery: getRecentAuditEvents(10, 'AUDIT_EMAIL_DELIVERY'),
        alertDelivery: getRecentAuditEvents(10, 'AUDIT_ALERT_DELIVERY'),
      },
    });
  } catch (err) {
    console.error('[owner/verify-alert-e2e] error:', err?.message || err);
    return res.status(500).json({
      ok: false,
      message: 'E2E verification failed',
      error: String(err?.message || err).slice(0, 200),
    });
  }
});

app.use('/api/owner', ownerControlRoutes);
app.use('/api/progression', progressionRoutes);
app.use('/api/soundtracks', require('./routes/soundtrackRoutes'));
app.use('/api/cosmetics', cosmeticRoutes);
app.use('/api/camo-locker', require('./routes/camoLockerRoutes'));
app.use('/api/admin/nuke-monitor', require('./routes/nukeMonitorRoutes'));
app.use('/api/admin/economy-security', require('./routes/economySecurityRoutes'));
app.use('/api/admin/storage-retention', require('./routes/storageRetentionRoutes'));
app.use('/api/entitlements', entitlementRoutes);
app.use('/api/best-moves', require('./routes/bestMoveRoutes'));
app.use('/api/listings', require('./routes/listingRankingRoutes'));
app.use('/api/offers', offersRoutes);
app.use('/api/business-offers', businessOffersRoutes);
app.use('/api/creators', creatorRoutes);
app.use('/api/savvy-shop', savvyShopRoutes);
app.use('/api/parties', partyRoutes);
app.use('/api/subscribe', subscribeRoutes);
app.use('/api/flip-rewards', flipRewardsRoutes);
app.use('/api/market-value', marketValueRoutes);
app.use('/api/savvy-market', savvyMarketRoutes);
app.use('/api/analytics', analyticsIngestRoutes);
app.use('/api/universe-demo', require('./routes/universeDemoAnalytics'));
app.use('/api/notifications', notificationsRoutes);
app.use('/api/scout-missions', require('./routes/scoutMissions'));
app.use('/api/contracts', require('./routes/contractsRoutes'));
app.use('/api/deal-streak', require('./routes/dealStreakRoutes'));
app.use('/api/test-alert', require('./routes/testAlert'));
app.use('/api/email', require('./routes/email'));
app.use('/api/admin/email-test', require('./routes/adminEmailTestRoutes'));

// Detailed readiness (email/mongo/jobs) — slower; use /api/health for fast probes.
function buildReadinessPayload() {
  const { getEmailEnvPresence, getEmailProvider, isEmailConfigured, auditEmailFrom } = require('./services/emailService');
  const { isMongoReady } = require('./lib/mongoBoot');
  const mongoState = mongoose.connection.readyState;
  const mongoStates = ['disconnected', 'connected', 'connecting', 'disconnecting'];
  const mongoReady = isMongoReady();
  return {
    ok: mongoReady,
    live: true,
    uptimeSec: Math.round(process.uptime()),
    mongo: {
      ready: mongoReady,
      readyState: mongoState,
      status: mongoStates[mongoState] || 'unknown',
      host: mongoose.connection.host || null,
    },
    jobs: {
      savvyScoutScan: isSavvyScoutBackgroundScanEnabled(),
      auctionCron: isAuctionCronRefreshEnabled(),
    },
    emailEnvPresent: getEmailEnvPresence(),
    emailProvider: getEmailProvider(),
    emailConfigured: isEmailConfigured(),
    alertEmailEnabled: String(process.env.ALERT_EMAIL_ENABLED || '').toLowerCase() === 'true',
    alertEmailDefault: (() => {
      const raw = process.env.ALERT_EMAIL_DEFAULT;
      if (raw != null && String(raw).trim() !== '') {
        return String(raw).toLowerCase() === 'true';
      }
      const { isProduction } = require('./config/envValidation');
      return isProduction();
    })(),
    emailFromAudit: auditEmailFrom(),
    lastBootAlertE2e,
  };
}

function sendReadiness(req, res) {
  const payload = buildReadinessPayload();
  res.status(payload.ok ? 200 : 503).json({
    ...payload,
    ...(req.requestId ? { requestId: req.requestId } : {}),
  });
}

app.get('/api/health/ready', sendReadiness);
app.get('/health/ready', sendReadiness);
app.get('/ready', sendReadiness);

async function onMongoConnected() {
  const { withJobLease } = require('./lib/distributedJobLock');
  const { verifyAndEnsureIndexes } = require('./lib/indexDeployment');
  const { runAlertEmailRetryWorker } = require('./services/alertEmailRetryService');

  try {
    const dryRun =
      String(process.env.INDEX_DEPLOY_DRY_RUN || '').toLowerCase() === 'true' ||
      String(process.env.INDEX_DEPLOY_DRY_RUN || '') === '1';
    const applyInProd = isProduction() && !dryRun;
    const indexReport = await verifyAndEnsureIndexes({ dryRun: !applyInProd });
    console.log(
      `[index-deploy] ok=${indexReport.ok} dryRun=${!applyInProd} existing=${indexReport.existing.length} created=${indexReport.created.length} conflicts=${indexReport.conflicts.length}`
    );
    if (indexReport.manualRequired?.length) {
      console.error('[index-deploy] MANUAL MIGRATION REQUIRED:', indexReport.manualRequired.join(', '));
    }
    if (isProduction() && !indexReport.ok) {
      console.error('[index-deploy] refusing production boot — unsafe index state');
      process.exit(1);
    }
  } catch (indexErr) {
    console.error('[index-deploy] preflight failed:', indexErr?.message || indexErr);
    if (isProduction()) process.exit(1);
  }

  const { isBetaRetentionRuntime, getRetentionPolicy } = require('./config/retentionPolicy');
  const { ensureRateLimitTtl } = require('./lib/rateLimitTtl');
  const { expireEndedAuctions } = require('./services/auctionExpirationService');

  try {
    const applyTtl = isBetaRetentionRuntime() && getRetentionPolicy().rateLimitTtlEnabled;
    const ttlReport = await ensureRateLimitTtl({ apply: applyTtl });
    console.log(
      `[rate-limit-ttl] apply=${applyTtl} ttlPresent=${Boolean(ttlReport.ttlPresent)} applied=${Boolean(ttlReport.applied)} pending=${Boolean(ttlReport.pending)}`
    );
  } catch (ttlErr) {
    console.error('[rate-limit-ttl] ensure failed:', ttlErr?.message || ttlErr);
  }

  // Initialize auction aggregator
  const auctionAggregator = new AuctionAggregator();

  if (isBetaRetentionRuntime()) {
    cron.schedule('*/10 * * * *', async () => {
      try {
        const leased = await withJobLease(
          'job:auction_expiration',
          async () => {
            const result = await expireEndedAuctions({ dryRun: false });
            console.log(`[cron] auction expiration updated=${result.updated} eligible=${result.eligible}`);
            auditCronJob('auction_expiration', { phase: 'done', ...result });
            return result;
          },
          { leaseMs: 8 * 60 * 1000 }
        );
        if (leased.skipped) {
          auditCronJob('auction_expiration', { phase: 'skipped', reason: leased.reason });
        }
      } catch (error) {
        console.error('[cron] auction expiration failed:', error?.message || error);
        auditCronJob('auction_expiration', { phase: 'error', message: error?.message });
      }
    });
    setTimeout(() => {
      void expireEndedAuctions({ dryRun: false })
        .then((result) => {
          console.log(`[boot] auction expiration updated=${result.updated} eligible=${result.eligible}`);
        })
        .catch((err) => {
          console.warn('[boot] auction expiration failed:', err?.message || err);
        });
    }, 20_000);
    console.log('⏰ Auction expiration enabled for beta/dev. Expired listings become ended, never sold.');
  } else {
    console.log('⏸ Auction expiration apply is held for production pending founder approval.');
  }

  if (isAuctionCronRefreshEnabled()) {
    cron.schedule('*/30 * * * *', async () => {
      try {
        const leased = await withJobLease(
          'job:auction_refresh',
          async () => {
            console.log('[cron] auction refresh starting');
            auditCronJob('auction_refresh', { phase: 'start' });
            const totalRefreshed = await auctionAggregator.refreshAuctionData();
            console.log(`[cron] auction refresh done: ${totalRefreshed} updated`);
            auditCronJob('auction_refresh', { phase: 'done', totalRefreshed });
            return { totalRefreshed };
          },
          { leaseMs: 25 * 60 * 1000 }
        );
        if (leased.skipped) {
          auditCronJob('auction_refresh', { phase: 'skipped', reason: leased.reason });
        }
      } catch (error) {
        console.error('[cron] auction refresh failed:', error?.message || error);
        auditCronJob('auction_refresh', { phase: 'error', message: error?.message });
      }
    });
    console.log('⏰ Auction cron refresh enabled (every 30m). Set DISABLE_AUCTION_CRON_REFRESH=true to pause.');
    const ingestOnBoot = String(process.env.EBAY_INGEST_ON_BOOT || 'true').toLowerCase() !== 'false';
    if (ingestOnBoot) {
      setTimeout(() => {
        void withJobLease(
          'job:auction_refresh',
          async () => {
            console.log('[boot] live eBay auction refresh starting');
            auditCronJob('auction_refresh', { phase: 'boot_start' });
            const totalRefreshed = await auctionAggregator.refreshAuctionData();
            console.log(`[boot] live eBay auction refresh done: ${totalRefreshed} updated`);
            auditCronJob('auction_refresh', { phase: 'boot_done', totalRefreshed });
            return { totalRefreshed };
          },
          { leaseMs: 25 * 60 * 1000 }
        ).catch((error) => {
          console.error('[boot] live eBay auction refresh failed:', error?.message || error);
          auditCronJob('auction_refresh', { phase: 'boot_error', message: error?.message });
        });
      }, 8_000);
      console.log('⏰ Immediate live eBay auction refresh scheduled after boot. Set EBAY_INGEST_ON_BOOT=false to skip.');
    }
  } else {
    console.log('⏸ Auction cron refresh disabled (DISABLE_AUCTION_CRON_REFRESH=true)');
  }

  cron.schedule('5 0 * * *', () => {
    void withJobLease(
      'job:scout_flight_season_rollover',
      async () => {
        auditCronJob('scout_flight_season_rollover', { phase: 'start' });
        await rolloverPendingSeasons();
        const season = await ensureCurrentSeason();
        console.log(`[cron] Scout Flight season ready: ${season?.seasonId} (${season?.status})`);
        auditCronJob('scout_flight_season_rollover', {
          phase: 'done',
          seasonId: season?.seasonId,
          status: season?.status,
        });
        return season;
      },
      { leaseMs: 30 * 60 * 1000 }
    ).catch((err) => {
      console.error('[cron] Scout Flight season rollover failed:', err?.message || err);
      auditCronJob('scout_flight_season_rollover', {
        phase: 'error',
        message: String(err?.message || err).slice(0, 200),
      });
    });
  });
  ensureCurrentSeason()
    .then((season) => {
      console.log(`🏆 Scout Flight championship season: ${season?.seasonId} (${season?.name})`);
    })
    .catch((err) => {
      console.warn('[ScoutFlight] ensureCurrentSeason on boot:', err?.message || err);
    });
  console.log('⏰ Scout Flight monthly season rollover enabled (daily 00:05 UTC).');

  if (isSavvyScoutBackgroundScanEnabled()) {
    const scoutCron = isProduction() ? '*/15 * * * *' : '*/5 * * * *';
    cron.schedule(scoutCron, () => {
      void withJobLease(
        'job:savvy_scout_alert_scan',
        async () => {
          auditCronJob('savvy_scout_alert_scan', { phase: 'start' });
          const result = await runSavvyScoutAlertScan();
          auditCronJob('savvy_scout_alert_scan', { phase: 'done', ...result });
          return result;
        },
        { leaseMs: 14 * 60 * 1000 }
      ).catch((err) => {
        console.error('[SavvyScout] scheduled scan error:', err?.message || err);
        auditCronJob('savvy_scout_alert_scan', {
          phase: 'error',
          message: String(err?.message || err).slice(0, 200),
        });
      });
    });
    console.log(
      `⏰ Savvy Scout background scan enabled (${isProduction() ? 'every 15m' : 'every 5m'}). Set DISABLE_SAVVY_SCOUT_SCAN=true to pause.`
    );
    const bootDelayMs = isProduction() ? 5 * 60 * 1000 : 15_000;
    setTimeout(() => {
      void withJobLease('job:savvy_scout_alert_scan', () => runSavvyScoutAlertScan(), {
        leaseMs: 14 * 60 * 1000,
      }).catch((err) => {
        console.warn('[SavvyScout] initial scan error:', err?.message || err);
      });
    }, bootDelayMs);
  } else {
    console.log('⏸ Savvy Scout background scan disabled (DISABLE_SAVVY_SCOUT_SCAN=true)');
  }

  cron.schedule('*/2 * * * *', () => {
    void runAlertEmailRetryWorker().catch((err) => {
      console.warn('[AlertEmailRetry] worker error:', err?.message || err);
    });
  });
  console.log('⏰ Alert email retry worker enabled (every 2m, distributed lease).');

  const { startSavvyMarketBackground } = require('./services/savvyMarket/bootstrap');
  startSavvyMarketBackground({ cron, withJobLease });

  const {
    isEconomySecurityAutoScanEnabled,
    runAutomaticEconomySecurityScan,
  } = require('./services/economySecurityAutoScanService');
  if (isEconomySecurityAutoScanEnabled()) {
    cron.schedule('*/10 * * * *', () => {
      void runAutomaticEconomySecurityScan({ trigger: 'cron' }).catch((err) => {
        console.warn('[EconomySecurity] automatic scan error:', err?.message || err);
      });
    });
    const economyBootDelayMs = isProduction() ? 45_000 : 20_000;
    setTimeout(() => {
      void runAutomaticEconomySecurityScan({ trigger: 'boot' }).catch((err) => {
        console.warn('[EconomySecurity] boot scan error:', err?.message || err);
      });
    }, economyBootDelayMs);
    console.log('⏰ Economy Security automatic flagging enabled (every 10m, distributed lease).');
  } else {
    console.log('⏸ Economy Security automatic flagging disabled (DISABLE_ECONOMY_SECURITY_AUTOSCAN=true)');
  }

  if (
    isProduction() &&
    String(process.env.ALERT_E2E_BOOT_DISABLED || '').toLowerCase() !== 'true'
  ) {
    const bootE2eEmail = String(process.env.ALERT_E2E_BOOT_EMAIL || '')
      .trim()
      .toLowerCase();
    if (bootE2eEmail) {
      const e2eDelayMs = 90_000;
      setTimeout(() => {
        void (async () => {
          try {
            const user = await User.findOne({ email: bootE2eEmail }).select(
              'username email savvyPoints pointsBalance membershipTier isPremium subscription alertEmailOnMatch'
            );
            if (!user) {
              lastBootAlertE2e = {
                at: new Date().toISOString(),
                ok: false,
                message: `boot e2e user not found: ${bootE2eEmail}`,
              };
              return;
            }
            console.log('[BOOT] Running alert E2E verify for', bootE2eEmail);
            const result = await runRealAlertE2eVerify(user, { limit: 6 });
            lastBootAlertE2e = {
              at: new Date().toISOString(),
              ok: result.ok,
              matchFound: result.matchFound,
              newMatches: result.newMatches,
              emailAttempted: result.emailAttempted,
              emailSent: result.emailSent,
              emailFailure: result.emailFailure,
              message: result.message,
              alert: result.alert,
              audit: result.audit,
            };
            console.log('[BOOT] alert E2E verify result:', JSON.stringify(lastBootAlertE2e));
          } catch (err) {
            lastBootAlertE2e = {
              at: new Date().toISOString(),
              ok: false,
              error: String(err?.message || err).slice(0, 200),
            };
            console.error('[BOOT] alert E2E verify failed:', err?.message || err);
          }
        })();
      }, e2eDelayMs);
      console.log(
        `🧪 Production boot alert E2E scheduled in ${e2eDelayMs / 1000}s for ${bootE2eEmail} (set ALERT_E2E_BOOT_DISABLED=true to skip)`
      );
    }
  }

  console.log(`🚀 Final10 Server running on port ${PORT}`);
  console.log(`📡 API available at http://localhost:${PORT}/api`);
  console.log(`🏥 Health check at http://localhost:${PORT}/api/health`);
  const grantSecretLen = String(process.env.OWNER_GRANT_SECRET || '').trim().length;
  console.log(
    grantSecretLen > 0
      ? `🔑 Owner grant bootstrap: enabled (secret length ${grantSecretLen})`
      : '🔑 Owner grant bootstrap: disabled (OWNER_GRANT_SECRET not set)'
  );
  console.log(`🌟 Savvy Universe Empire is LIVE!`);
  const { logEmailStartup } = require('./services/emailService');
  logEmailStartup();
  const { logOAuthStartup } = require('./config/socialAuthConfig');
  logOAuthStartup();
  const { logEbayAuthStartupCheck, getEbayAppToken } = require('./services/ebayAuthService');
  logEbayAuthStartupCheck();
  getEbayAppToken()
    .then((token) => {
      console.log(
        token
          ? 'eBay app token: warmed successfully'
          : 'eBay app token: unavailable — live Browse search will stay unavailable'
      );
    })
    .catch((err) => {
      console.warn('eBay app token warm-up error:', err.message);
    });
  console.log('eBay auth mode: client-credentials application token; no mock search fallback');
  console.log(`eBay env: ${process.env.EBAY_ENV || 'production'}`);
  printSecurityStartupReport();
}

// --- DATABASE CONNECTION (retries — HTTP server stays up for /api/health) ---
const { startMongoConnection } = require('./lib/mongoBoot');
startMongoConnection({ port: PORT, onConnected: onMongoConnected });

// --- 404 HANDLER (before centralized error handler) ---
const { ensureCorsHeaders } = require('./middleware/cors');
app.use('*', (req, res) => {
  ensureCorsHeaders(req, res);
  res.status(404).json({
    code: 'NOT_FOUND',
    message: 'Route not found',
    ...(req.requestId ? { requestId: req.requestId } : {}),
  });
});

const { errorHandler } = require('./middleware/errorHandler');
app.use(errorHandler);

// --- GRACEFUL SHUTDOWN ---
let shuttingDown = false;

async function gracefulShutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`${signal} received, shutting down gracefully`);
  await new Promise((resolve) => {
    if (!server || !server.close) {
      resolve();
      return;
    }
    server.close(() => resolve());
    setTimeout(resolve, 10000);
  });
  try {
    await mongoose.connection.close();
    console.log('MongoDB connection closed');
  } catch (err) {
    console.error('[shutdown] Mongo close error:', err?.message);
  }
  process.exit(0);
}

process.on('SIGTERM', () => {
  void gracefulShutdown('SIGTERM');
});

process.on('SIGINT', () => {
  void gracefulShutdown('SIGINT');
});


