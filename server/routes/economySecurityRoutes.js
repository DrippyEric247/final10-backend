const express = require('express');
const auth = require('../middleware/auth');
const { requireAdminAccess } = require('../middleware/requireRole');
const {
  getEconomySecuritySummary,
  scanMonitoringFlags,
} = require('../services/economySecurityService');
const { buildReconciliationPlan } = require('../services/savvyReconciliationPlanService');

const router = express.Router();
router.use(auth, requireAdminAccess());

router.get('/summary', async (req, res, next) => {
  try {
    const summary = await getEconomySecuritySummary();
    return res.json(summary);
  } catch (err) {
    return next(err);
  }
});

router.post('/scan', async (req, res, next) => {
  try {
    const result = await scanMonitoringFlags({ trigger: 'admin' });
    const summary = await getEconomySecuritySummary();
    return res.json({ ...result, summary });
  } catch (err) {
    return next(err);
  }
});

router.get('/reconciliation-plan', async (req, res, next) => {
  try {
    const plan = await buildReconciliationPlan();
    return res.json(plan);
  } catch (err) {
    return next(err);
  }
});

module.exports = router;
