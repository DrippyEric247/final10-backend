const express = require('express');
const auth = require('../middleware/auth');
const { requireAdminAccess } = require('../middleware/requireRole');
const { buildStorageRetentionReport } = require('../services/storageRetentionReportService');
const { expireEndedAuctions } = require('../services/auctionExpirationService');
const { applyListingRetention } = require('../services/listingRetentionService');
const { isBetaRetentionRuntime } = require('../config/retentionPolicy');

const router = express.Router();

router.get('/report', auth, requireAdminAccess(), async (_req, res) => {
  try {
    const report = await buildStorageRetentionReport();
    res.json(report);
  } catch (err) {
    console.error('[storage-retention] report failed:', err?.message || err);
    res.status(500).json({ ok: false, message: 'Storage retention report failed' });
  }
});

router.post('/expire-preview', auth, requireAdminAccess(), async (_req, res) => {
  try {
    const result = await expireEndedAuctions({ dryRun: true });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, message: 'Expiration preview failed' });
  }
});

router.post('/expire-apply-beta', auth, requireAdminAccess(), async (_req, res) => {
  try {
    if (!isBetaRetentionRuntime()) {
      return res.status(403).json({
        ok: false,
        message: 'Auction expiration apply is limited to beta until founder production approval.',
      });
    }
    const result = await expireEndedAuctions({ dryRun: false });
    res.json({ ok: true, ...result });
  } catch (err) {
    res.status(500).json({ ok: false, message: 'Beta expiration apply failed' });
  }
});

router.post('/retention-apply', auth, requireAdminAccess(), async (_req, res) => {
  const result = await applyListingRetention();
  res.status(403).json({
    ok: false,
    ...result,
    message: 'Destructive retention is disabled pending founder approval.',
  });
});

module.exports = router;
