const router = require('express').Router();
const Alert = require('../models/Alert');
const auth = require('../middleware/auth');
const User = require('../models/User');
const { isBetaTester, logBetaUsage } = require('../services/betaTesterService');
const { auditAlertCreated } = require('../services/auditLogger');
const {
  createAlertAuthoritative,
  AlertLimitError,
  serializeAlertForClient,
  refreshAlertScheduleIfNeeded,
  countActiveAlerts,
} = require('../services/alertCreationService');
const { getEntitlementByUserId } = require('../services/premiumEntitlementService');
const { resolveAlertSpeedProfile } = require('../services/alertTimingService');
const { normalizeAlertKeywords } = require('../lib/alertKeywords');
const { sendApiError } = require('../middleware/apiResponse');
const { alertMutationLimiter } = require('../middleware/rateLimits');

function optionalAlertPrice(value) {
  if (value == null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return Number.NaN;
  return n;
}

const USER_ALERT_FIELDS =
  'subscription membershipTier premiumTier isPremium premium referralCodeUsed foundingTesterProgramCompleted betaTester foundingAccess betaAccessExpiresAt subscriptionExpires membershipExpiresAt perkMachine';
const ALERT_MATCH_LISTING_FIELDS = {
  path: 'matches.auction',
  select: 'title currentBid timeRemaining source url images seller bidCount',
};

// Get my alerts — server-authoritative scheduling state
router.get('/', auth, async (req, res) => {
  const alerts = await Alert.find({ user: req.user.id })
    .sort('-updatedAt')
    .populate(ALERT_MATCH_LISTING_FIELDS);

  const refreshed = [];
  for (const alert of alerts) {
    const updated = await refreshAlertScheduleIfNeeded(alert, req.user.id);
    if (!updated) continue;
    // Schedule refresh can return a newly queried document without the match listings.
    refreshed.push(updated === alert ? alert : await updated.populate(ALERT_MATCH_LISTING_FIELDS));
  }
  res.json(refreshed.map(serializeAlertForClient));
});

// Create alert — server limit + activation schedule
router.post('/', auth, alertMutationLimiter, async (req, res) => {
  try {
    const {
      name,
      keywords = [],
      minPrice,
      maxPrice,
      minConfidence = 70,
      sources = ['ebay'],
      persona = 'buyer',
      kind = 'custom',
      status = 'active',
      context = {},
    } = req.body;

    if (!name || !Array.isArray(keywords)) {
      return sendApiError(res, req, 400, 'INVALID_PAYLOAD', 'Invalid payload');
    }

    if (
      req.body?.nextScanAt != null ||
      req.body?.eligibleAt != null ||
      req.body?.effectiveSpeedTier != null ||
      req.body?.alertsMax != null
    ) {
      return sendApiError(
        res,
        req,
        400,
        'CLIENT_SCHEDULE_REJECTED',
        'Client cannot set alert scheduling or limit fields.'
      );
    }

    const user = await User.findById(req.user.id).select(USER_ALERT_FIELDS);
    if (!user) return sendApiError(res, req, 404, 'NOT_FOUND', 'User not found');

    const ent = await getEntitlementByUserId(req.user.id);
    const profile = await resolveAlertSpeedProfile(req.user.id, user, ent);
    const tierCfg = require('../services/betaTesterService').getTierConfigForUser(user, ent);
    const activeCount = await countActiveAlerts(req.user.id);

    const parsedMin = optionalAlertPrice(minPrice);
    const parsedMax = optionalAlertPrice(maxPrice);
    if (Number.isNaN(parsedMin) || Number.isNaN(parsedMax)) {
      return sendApiError(res, req, 400, 'INVALID_PRICE', 'Enter a valid price, or leave it blank.');
    }
    if (parsedMin != null && parsedMax != null && parsedMin > parsedMax) {
      return sendApiError(res, req, 400, 'INVALID_PRICE', 'Minimum price cannot be higher than the maximum.');
    }

    const alert = await createAlertAuthoritative(req.user.id, user, ent, {
      name,
      keywords,
      minPrice: parsedMin,
      maxPrice: parsedMax,
      minConfidence,
      sources,
      persona,
      kind,
      status,
      context,
    });

    await User.findByIdAndUpdate(req.user.id, { alertEmailOnMatch: true });

    if (isBetaTester(user)) {
      void logBetaUsage(user._id, 'alert_created', { name: String(name).slice(0, 80) });
    }

    auditAlertCreated({
      userId: String(req.user.id),
      alertId: String(alert._id),
      keywordCount: alert.keywords?.length || 0,
      tier: profile.label,
      alertsMax: tierCfg.alertsMax,
      existingCount: activeCount,
      eligibleAt: alert.eligibleAt,
      nextScanAt: alert.nextScanAt,
    });

    setImmediate(() => {
      try {
        const { recordScoutMissionTrigger } = require('../services/scoutMissionProgressService');
        void recordScoutMissionTrigger(req.user.id, 'create_alert', {
          source: 'server',
          dedupeKey: `create_alert:${String(alert._id)}`,
        });
      } catch {
        /* non-blocking */
      }
    });

    return res.status(201).json({
      ...serializeAlertForClient(alert),
      alertsMax: tierCfg.alertsMax,
      alertsRemaining: Number.isFinite(tierCfg.alertsMax)
        ? Math.max(0, tierCfg.alertsMax - (activeCount + 1))
        : null,
      alertSpeedTier: profile.tier,
      alertsSpeed: tierCfg.alertsSpeed,
    });
  } catch (err) {
    if (err instanceof AlertLimitError || err?.code === 'ALERT_LIMIT_REACHED') {
      return sendApiError(res, req, 403, 'ALERT_LIMIT_REACHED', err.message, err.details || {});
    }
    auditAlertCreated({
      userId: String(req.user?.id || ''),
      error: true,
      message: String(err?.message || '').slice(0, 200),
    });
    console.error('[alerts] create failed:', err?.message || err);
    return sendApiError(res, req, err.status || 500, err.code || 'ALERT_CREATE_FAILED', err.message || 'Could not create alert');
  }
});

router.patch('/:id/toggle', auth, alertMutationLimiter, async (req, res) => {
  const alert = await Alert.findOne({ _id: req.params.id, user: req.user.id });
  if (!alert) return sendApiError(res, req, 404, 'NOT_FOUND', 'Not found');

  const willActivate = !alert.isActive;
  if (willActivate) {
    const user = await User.findById(req.user.id).select(USER_ALERT_FIELDS);
    const ent = await getEntitlementByUserId(req.user.id);
    const tierCfg = require('../services/betaTesterService').getTierConfigForUser(user, ent);
    const activeCount = await countActiveAlerts(req.user.id);
    if (Number.isFinite(tierCfg.alertsMax) && activeCount >= tierCfg.alertsMax) {
      return sendApiError(res, req, 403, 'ALERT_LIMIT_REACHED', `Alert limit reached for ${tierCfg.label} plan`, {
        alertsMax: tierCfg.alertsMax,
      });
    }
  }

  alert.isActive = !alert.isActive;
  if (alert.isActive && alert.status === 'paused') alert.status = 'active';
  if (!alert.isActive) alert.status = 'paused';
  await alert.save();
  res.json(serializeAlertForClient(alert));
});

router.patch('/:id', auth, alertMutationLimiter, async (req, res) => {
  const alert = await Alert.findOne({ _id: req.params.id, user: req.user.id });
  if (!alert) return sendApiError(res, req, 404, 'NOT_FOUND', 'Not found');

  const body = req.body || {};
  if (
    body.nextScanAt != null ||
    body.eligibleAt != null ||
    body.effectiveSpeedTier != null ||
    body.lastScannedAt != null
  ) {
    return sendApiError(
      res,
      req,
      400,
      'CLIENT_SCHEDULE_REJECTED',
      'Client cannot modify alert scheduling fields.'
    );
  }

  if (body.name != null) alert.name = String(body.name).trim().slice(0, 200);
  if (Array.isArray(body.keywords)) {
    alert.keywords = normalizeAlertKeywords(body.keywords);
    if (!alert.keywords.length) {
      return sendApiError(res, req, 400, 'INVALID_PAYLOAD', 'At least one keyword is required');
    }
  }
  if (body.minPrice !== undefined || body.maxPrice !== undefined) {
    const nextMin = body.minPrice !== undefined ? optionalAlertPrice(body.minPrice) : alert.minPrice;
    const nextMax = body.maxPrice !== undefined ? optionalAlertPrice(body.maxPrice) : alert.maxPrice;
    if (Number.isNaN(nextMin) || Number.isNaN(nextMax)) {
      return sendApiError(res, req, 400, 'INVALID_PRICE', 'Enter a valid price, or leave it blank.');
    }
    if (nextMin != null && nextMax != null && Number(nextMin) > Number(nextMax)) {
      return sendApiError(res, req, 400, 'INVALID_PRICE', 'Minimum price cannot be higher than the maximum.');
    }
    if (body.minPrice !== undefined) alert.minPrice = nextMin;
    if (body.maxPrice !== undefined) alert.maxPrice = nextMax;
  }
  if (body.minConfidence != null) {
    const c = Number(body.minConfidence);
    if (Number.isFinite(c)) alert.minConfidence = Math.min(100, Math.max(0, Math.round(c)));
  }
  if (body.kind != null) alert.kind = String(body.kind).slice(0, 64);
  if (body.persona != null) alert.persona = body.persona;
  if (Array.isArray(body.sources)) alert.sources = body.sources;
  if (body.status != null) alert.status = body.status;
  if (body.context != null && typeof body.context === 'object') {
    const { nextScanAt, eligibleAt, alertSpeedTier, ...safe } = body.context;
    alert.context = { ...alert.context, ...safe };
  }
  await alert.save();
  res.json(serializeAlertForClient(alert));
});

router.delete('/:id', auth, alertMutationLimiter, async (req, res) => {
  const del = await Alert.findOneAndDelete({ _id: req.params.id, user: req.user.id });
  if (!del) return sendApiError(res, req, 404, 'NOT_FOUND', 'Not found');
  res.json({ ok: true });
});

module.exports = router;
