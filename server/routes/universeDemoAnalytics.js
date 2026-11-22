const express = require("express");
const auth = require("../middleware/auth");
const { requireAdminAccess } = require("../middleware/requireRole");
const { acceptDemoEvent, demoReport } = require("../services/universeDemoAnalytics");

const router = express.Router();
const hits = new Map();

function limitPublic(req, res, next) {
  const key = req.ip || "unknown";
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((stamp) => now - stamp < 60000);
  if (recent.length >= 90) {
    return res.status(429).json({ ok: false, code: "RATE_LIMIT" });
  }
  recent.push(now);
  hits.set(key, recent);
  return next();
}

router.post("/event", limitPublic, (req, res) => {
  const name = typeof req.body?.name === "string" ? req.body.name : "";
  const result = acceptDemoEvent(name, req.body?.props);
  if (!result.ok) return res.status(400).json(result);
  return res.status(204).end();
});

router.get("/report", auth, requireAdminAccess(), (_req, res) => {
  res.json(demoReport());
});

module.exports = router;
