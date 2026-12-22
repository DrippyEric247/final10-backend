/**
 * Savvy Earnings Velocity Monitor.
 * Computes rolling-window earning distributions and legitimate maxima.
 * Monitoring only — never mutates wallets.
 */
const SavvyTransaction = require('../models/SavvyTransaction');
const Alert = require('../models/Alert');
const { classifyEarning, isReconciliationSource } = require('../config/savvyEarningClass');
const {
  WINDOWS,
  LEGITIMATE_MAX_BY_WINDOW,
  EFFECTIVE_MULTIPLIER_MAX,
  CHAMPIONSHIP_JACKPOT_CEILING,
  PRESTIGE_OR_SUBSCRIPTION_NOTE,
  PERK_BURST,
  ALERT_FARMING_FEW_ALERTS_7D,
  legitimateMaxForWindow,
  ordinaryEligibilityFloor,
  exceptionalEligibilityFloor,
  alertFarmingCount,
} = require('../config/savvyEarningsVelocityConfig');

function percentile(sorted, p) {
  if (!sorted.length) return 0;
  const rank = Math.ceil((p / 100) * sorted.length);
  return sorted[Math.min(sorted.length - 1, Math.max(0, rank - 1))];
}

function summarizeAmounts(amounts) {
  const sorted = amounts.slice().sort((a, b) => a - b);
  const totalIssued = sorted.reduce((sum, n) => sum + n, 0);
  const avg = sorted.length ? Math.round((totalIssued / sorted.length) * 100) / 100 : 0;
  return {
    accounts: sorted.length,
    totalIssued,
    avg,
    median: percentile(sorted, 50),
    max: sorted.length ? sorted[sorted.length - 1] : 0,
    p50: percentile(sorted, 50),
    p90: percentile(sorted, 90),
    p95: percentile(sorted, 95),
    p99: percentile(sorted, 99),
  };
}

function earningCreditQuery(extra = {}) {
  return {
    status: 'completed',
    amount: { $gt: 0 },
    source: { $nin: ['legacy_opening_backfill', 'legacy_opening_backfill_reverse'] },
    ...extra,
  };
}

async function creditsSince(since) {
  return SavvyTransaction.find(earningCreditQuery({ createdAt: { $gte: since } }))
    .select('userId amount source createdAt transactionId idempotencyKey')
    .sort({ createdAt: 1 })
    .lean();
}

function groupByUser(rows) {
  const byUser = new Map();
  for (const row of rows) {
    const key = String(row.userId);
    if (!byUser.has(key)) byUser.set(key, []);
    byUser.get(key).push(row);
  }
  return byUser;
}

function emptyClassSums() {
  return { all: 0, ordinary: 0, jackpot: 0, admin: 0, exceptional: 0, alertCount: 0, alertAmount: 0, count: 0 };
}

function addRowToSums(sums, row) {
  const cls = classifyEarning(row.source, row.amount);
  sums.all += row.amount;
  sums[cls] += row.amount;
  sums.count += 1;
  if (row.source === 'alert_trigger') {
    sums.alertCount += 1;
    sums.alertAmount += row.amount;
  }
}

function subtractRowFromSums(sums, row) {
  const cls = classifyEarning(row.source, row.amount);
  sums.all -= row.amount;
  sums[cls] -= row.amount;
  sums.count -= 1;
  if (row.source === 'alert_trigger') {
    sums.alertCount -= 1;
    sums.alertAmount -= row.amount;
  }
}

function evidenceFromRows(rows, limit = 20) {
  return rows.slice(-limit).map((item) => ({
    transactionId: item.transactionId,
    source: item.source,
    amount: item.amount,
    class: classifyEarning(item.source, item.amount),
    createdAt: item.createdAt,
    idempotencyKey: item.idempotencyKey || null,
  }));
}

function peakWindow(rows, windowMs) {
  let left = 0;
  let sum = 0;
  let best = { earned: 0, count: 0, at: null, sources: {}, evidence: [] };
  const windowRows = [];
  for (let right = 0; right < rows.length; right += 1) {
    sum += rows[right].amount;
    windowRows.push(rows[right]);
    while (rows[right].createdAt - rows[left].createdAt > windowMs) {
      sum -= rows[left].amount;
      windowRows.shift();
      left += 1;
    }
    if (sum > best.earned) {
      const sources = {};
      for (const item of windowRows) {
        sources[item.source] = (sources[item.source] || 0) + item.amount;
      }
      best = {
        earned: sum,
        count: windowRows.length,
        at: rows[right].createdAt,
        sources,
        evidence: evidenceFromRows(windowRows, 12),
      };
    }
  }
  return best;
}

function peakClassWindows(rows, windowMs) {
  const peaks = {
    all: 0,
    ordinary: 0,
    jackpot: 0,
    admin: 0,
    exceptional: 0,
    alertCount: 0,
    alertAmount: 0,
  };
  let left = 0;
  const sums = emptyClassSums();
  for (let right = 0; right < rows.length; right += 1) {
    addRowToSums(sums, rows[right]);
    while (rows[right].createdAt - rows[left].createdAt > windowMs) {
      subtractRowFromSums(sums, rows[left]);
      left += 1;
    }
    for (const key of Object.keys(peaks)) {
      if (sums[key] > peaks[key]) peaks[key] = sums[key];
    }
  }
  return peaks;
}

function classSumsForRows(rows) {
  const sums = emptyClassSums();
  const sources = {};
  for (const row of rows) {
    addRowToSums(sums, row);
    sources[row.source] = (sources[row.source] || 0) + 1;
  }
  return { sums, sources };
}

function dynamicThresholds(windowKey, classSums, ordinaryStats = {}) {
  const ordinarySoft = Math.max(
    ordinaryEligibilityFloor(windowKey),
    Math.round((ordinaryStats.p99 || 0) * 1.1),
    Math.round((ordinaryStats.p95 || 0) * 2)
  );
  const jackpotAllowance = Math.min(
    Math.max(0, classSums.jackpot || 0),
    CHAMPIONSHIP_JACKPOT_CEILING + 500
  );
  const adminAllowance = Math.max(0, classSums.admin || 0);
  const exceptionalAllowance = Math.min(
    Math.max(0, classSums.exceptional || 0),
    exceptionalEligibilityFloor(windowKey)
  );
  return {
    ordinarySoft,
    jackpotAllowance,
    adminAllowance,
    exceptionalAllowance,
    accountSoft: ordinarySoft + jackpotAllowance + adminAllowance + exceptionalAllowance,
    hardMax: legitimateMaxForWindow(windowKey),
    alertCountMax: alertFarmingCount(windowKey),
  };
}

async function currentWindowVelocity(now = new Date()) {
  const result = {};
  for (const [windowKey, ms] of Object.entries(WINDOWS)) {
    const rows = await creditsSince(new Date(now.getTime() - ms));
    const byUser = groupByUser(rows);
    const amounts = [];
    const ordinary = [];
    const jackpot = [];
    const admin = [];
    const exceptional = [];
    const top = [];
    const pendingTop = [];
    for (const [userId, userRows] of byUser.entries()) {
      const { sums } = classSumsForRows(userRows);
      amounts.push(sums.all);
      ordinary.push(sums.ordinary);
      jackpot.push(sums.jackpot);
      admin.push(sums.admin);
      exceptional.push(sums.exceptional);
      pendingTop.push({ userId, sums, count: userRows.length });
    }
    const ordinaryStats = summarizeAmounts(ordinary);
    for (const row of pendingTop) {
      const thresholds = dynamicThresholds(windowKey, row.sums, ordinaryStats);
      top.push({
        userId: row.userId,
        earned: row.sums.all,
        ordinary: row.sums.ordinary,
        jackpot: row.sums.jackpot,
        admin: row.sums.admin,
        exceptional: row.sums.exceptional,
        alertCount: row.sums.alertCount,
        count: row.count,
        legitimateMax: thresholds.hardMax,
        ordinarySoft: thresholds.ordinarySoft,
        overLegitimateMax: row.sums.all > thresholds.hardMax,
      });
    }
    top.sort((a, b) => b.earned - a.earned);
    result[windowKey] = {
      ...summarizeAmounts(amounts),
      legitimateMax: legitimateMaxForWindow(windowKey),
      ordinary: ordinaryStats,
      jackpot: summarizeAmounts(jackpot),
      admin: summarizeAmounts(admin),
      exceptional: summarizeAmounts(exceptional),
      ordinarySoft: dynamicThresholds(windowKey, emptyClassSums(), ordinaryStats).ordinarySoft,
      alertCountMax: alertFarmingCount(windowKey),
      top: top.slice(0, 8),
    };
  }
  return result;
}

async function historicalWindowVelocity() {
  const rows = await SavvyTransaction.find(earningCreditQuery())
    .select('userId amount source createdAt transactionId idempotencyKey')
    .sort({ createdAt: 1 })
    .lean();
  const byUser = groupByUser(rows);
  const result = {};
  for (const [windowKey, ms] of Object.entries(WINDOWS)) {
    const perAccountMax = [];
    const ordinary = [];
    const jackpot = [];
    const admin = [];
    const exceptional = [];
    const alertCounts = [];
    let peak = { earned: 0, userId: null, at: null, count: 0, sources: {} };
    for (const [userId, userRows] of byUser.entries()) {
      const best = peakWindow(userRows, ms);
      const classPeaks = peakClassWindows(userRows, ms);
      perAccountMax.push(best.earned);
      ordinary.push(classPeaks.ordinary);
      jackpot.push(classPeaks.jackpot);
      admin.push(classPeaks.admin);
      exceptional.push(classPeaks.exceptional);
      alertCounts.push(classPeaks.alertCount);
      if (best.earned > peak.earned) {
        peak = { ...best, userId };
      }
    }
    const ordinaryStats = summarizeAmounts(ordinary);
    result[windowKey] = {
      ...summarizeAmounts(perAccountMax),
      legitimateMax: legitimateMaxForWindow(windowKey),
      ordinary: ordinaryStats,
      jackpot: summarizeAmounts(jackpot),
      admin: summarizeAmounts(admin),
      exceptional: summarizeAmounts(exceptional),
      alertCount: summarizeAmounts(alertCounts),
      ordinarySoft: dynamicThresholds(windowKey, emptyClassSums(), ordinaryStats).ordinarySoft,
      alertCountMax: alertFarmingCount(windowKey),
      peak,
    };
  }
  return result;
}

function findingsForWindow({ windowKey, rows, now, historicalOrdinary, alertCountOnAccount }) {
  const findings = [];
  const { sums, sources } = classSumsForRows(rows);
  const thresholds = dynamicThresholds(windowKey, sums, historicalOrdinary || {});
  const evidence = evidenceFromRows(rows, 20);

  if (sums.all > thresholds.hardMax) {
    findings.push({
      reason: 'velocity_exceeded',
      windowKey,
      earned: sums.all,
      legitimateMax: thresholds.hardMax,
      evidence,
    });
  }

  if (sums.ordinary > thresholds.ordinarySoft) {
    findings.push({
      reason: 'ordinary_velocity_exceeded',
      windowKey,
      earned: sums.ordinary,
      legitimateMax: thresholds.ordinarySoft,
      evidence: evidence.filter((item) => item.class === 'ordinary'),
    });
  }

  if (sums.jackpot > CHAMPIONSHIP_JACKPOT_CEILING + 500) {
    findings.push({
      reason: 'jackpot_duplication',
      windowKey,
      earned: sums.jackpot,
      legitimateMax: CHAMPIONSHIP_JACKPOT_CEILING + 500,
      evidence: evidence.filter((item) => item.class === 'jackpot'),
    });
  }

  const championshipCount = rows.filter((row) => row.source === 'scout_flight_championship').length;
  if (championshipCount > 1 && (windowKey === '1m' || windowKey === '10m' || windowKey === '1h' || windowKey === '24h')) {
    findings.push({
      reason: 'jackpot_duplication',
      windowKey,
      earned: sums.jackpot,
      legitimateMax: CHAMPIONSHIP_JACKPOT_CEILING,
      evidence: evidence.filter((item) => item.source === 'scout_flight_championship'),
    });
  }

  if (sums.exceptional > exceptionalEligibilityFloor(windowKey) && sums.exceptional > 0) {
    findings.push({
      reason: 'exceptional_eligibility_exceeded',
      windowKey,
      earned: sums.exceptional,
      legitimateMax: exceptionalEligibilityFloor(windowKey),
      evidence: evidence.filter((item) => item.class === 'exceptional'),
    });
  }

  if (sums.alertCount > thresholds.alertCountMax) {
    findings.push({
      reason: 'alert_reward_farming',
      windowKey,
      earned: sums.alertAmount,
      legitimateMax: thresholds.alertCountMax,
      evidence: evidence.filter((item) => item.source === 'alert_trigger'),
      alertCount: sums.alertCount,
    });
  }

  if (
    windowKey === '7d' &&
    sums.alertCount >= ALERT_FARMING_FEW_ALERTS_7D &&
    alertCountOnAccount > 0 &&
    alertCountOnAccount <= 2
  ) {
    findings.push({
      reason: 'alert_reward_farming',
      windowKey,
      earned: sums.alertAmount,
      legitimateMax: ALERT_FARMING_FEW_ALERTS_7D,
      evidence: evidence.filter((item) => item.source === 'alert_trigger'),
      alertCount: sums.alertCount,
      alertsOwned: alertCountOnAccount,
    });
  }

  const repeated = Object.entries(sources).filter(([source, count]) => {
    if (source === 'alert_trigger') return false;
    if (windowKey === '1h' && count >= 80) return true;
    if (windowKey === '24h' && count >= 160) return true;
    return false;
  });
  if (repeated.length && sums.all <= thresholds.hardMax) {
    findings.push({
      reason: 'repeated_below_max_earnings',
      windowKey,
      earned: sums.all,
      legitimateMax: thresholds.hardMax,
      evidence,
      repeatedSources: Object.fromEntries(repeated),
    });
  }

  return findings;
}

function ordinaryWithoutAlerts(rows) {
  return rows
    .filter((row) => classifyEarning(row.source, row.amount) === 'ordinary' && row.source !== 'alert_trigger')
    .reduce((sum, row) => sum + row.amount, 0);
}

function unusualOrdinaryLine(ordinaryStats = {}) {
  const p95 = Number(ordinaryStats.p95) || 0;
  const median = Number(ordinaryStats.median) || 0;
  if (p95 <= 0 && median <= 0) return 0;
  return Math.max(p95, median * 3, 1);
}

function ordinaryCreditCount(rows) {
  return rows.filter(
    (row) => classifyEarning(row.source, row.amount) === 'ordinary' && row.source !== 'alert_trigger'
  ).length;
}

function earlyWarningFindings(recentRows, ordinaryStatsByWindow = {}, now = new Date()) {
  const findings = [];
  const dailyStats = ordinaryStatsByWindow['24h'] || {};
  const weekStats = ordinaryStatsByWindow['7d'] || {};
  const dailyLine = unusualOrdinaryLine(dailyStats);
  if (dailyLine <= 0) return findings;

  const dayMs = 24 * 60 * 60 * 1000;
  const unusualDays = [];
  for (let day = 0; day < 7; day += 1) {
    const end = now.getTime() - day * dayMs;
    const start = end - dayMs;
    const dayRows = recentRows.filter((row) => {
      const ts = new Date(row.createdAt).getTime();
      return ts > start && ts <= end;
    });
    const earned = ordinaryWithoutAlerts(dayRows);
    const count = ordinaryCreditCount(dayRows);
    if (earned > dailyLine && count >= 8) {
      unusualDays.push({
        dayOffset: day,
        earned,
        evidence: evidenceFromRows(
          dayRows.filter((row) => classifyEarning(row.source, row.amount) === 'ordinary' && row.source !== 'alert_trigger'),
          12
        ),
      });
    }
  }

  const weekOrdinary = ordinaryWithoutAlerts(recentRows);
  const weekLine = Math.max(Number(weekStats.p99) || 0, dailyLine);
  const ordinarySoft = dynamicThresholds('7d', emptyClassSums(), weekStats).ordinarySoft;
  if (unusualDays.length >= 3 && weekOrdinary > weekLine && weekOrdinary <= ordinarySoft) {
    findings.push({
      reason: 'ordinary_early_warning',
      windowKey: '7d',
      earned: weekOrdinary,
      legitimateMax: weekLine,
      evidence: unusualDays.flatMap((row) => row.evidence).slice(0, 20),
      unusualDays: unusualDays.length,
    });
  }
  return findings;
}

async function loadUserCredits(userId, since = null) {
  const query = earningCreditQuery({ userId });
  if (since) query.createdAt = { $gte: since };
  return SavvyTransaction.find(query)
    .select('amount source createdAt transactionId idempotencyKey')
    .sort({ createdAt: 1 })
    .lean();
}

let ordinaryStatsCache = { at: 0, value: null };

async function cachedOrdinaryStats() {
  if (ordinaryStatsCache.value && Date.now() - ordinaryStatsCache.at < 60 * 1000) {
    return ordinaryStatsCache.value;
  }
  const historical = await historicalWindowVelocity();
  const value = {};
  for (const key of Object.keys(WINDOWS)) value[key] = historical[key].ordinary;
  ordinaryStatsCache = { at: Date.now(), value };
  return value;
}

async function evaluateAccountVelocity(userId, now = new Date(), historicalOrdinaryByWindow = null) {
  const findings = [];
  const alertCountOnAccount = await Alert.countDocuments({ user: userId });
  const recent = await loadUserCredits(userId, new Date(now.getTime() - WINDOWS['7d']));
  const historicalOrdinary = historicalOrdinaryByWindow || await cachedOrdinaryStats();

  for (const [windowKey, ms] of Object.entries(WINDOWS)) {
    const rows = recent.filter((row) => now.getTime() - new Date(row.createdAt).getTime() <= ms);
    findings.push(
      ...findingsForWindow({
        windowKey,
        rows,
        now,
        historicalOrdinary: historicalOrdinary[windowKey] || {},
        alertCountOnAccount,
      })
    );
  }
  findings.push(...earlyWarningFindings(recent, historicalOrdinary, now));

  const allRows = await loadUserCredits(userId);
  for (const [windowKey, ms] of Object.entries(WINDOWS)) {
    const peaks = peakClassWindows(allRows, ms);
    if (peaks.alertCount > alertFarmingCount(windowKey)) {
      const peakRows = [];
      let left = 0;
      let best = { count: 0, rows: [] };
      const windowRows = [];
      for (let right = 0; right < allRows.length; right += 1) {
        windowRows.push(allRows[right]);
        while (allRows[right].createdAt - allRows[left].createdAt > ms) {
          windowRows.shift();
          left += 1;
        }
        const count = windowRows.filter((row) => row.source === 'alert_trigger').length;
        if (count > best.count) best = { count, rows: windowRows.slice() };
      }
      peakRows.push(...best.rows.filter((row) => row.source === 'alert_trigger'));
      findings.push({
        reason: 'alert_reward_farming',
        windowKey: `historical_${windowKey}`,
        earned: peaks.alertAmount,
        legitimateMax: alertFarmingCount(windowKey),
        evidence: evidenceFromRows(peakRows, 20),
        alertCount: peaks.alertCount,
      });
    }
    if (peaks.jackpot > CHAMPIONSHIP_JACKPOT_CEILING + 500) {
      findings.push({
        reason: 'jackpot_duplication',
        windowKey: `historical_${windowKey}`,
        earned: peaks.jackpot,
        legitimateMax: CHAMPIONSHIP_JACKPOT_CEILING + 500,
        evidence: evidenceFromRows(
          allRows.filter((row) => classifyEarning(row.source, row.amount) === 'jackpot'),
          20
        ),
      });
    }
  }

  const seen = new Set();
  return findings.filter((finding) => {
    const key = `${finding.reason}:${finding.windowKey}:${finding.earned}:${finding.alertCount || 0}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function velocityPolicySummary() {
  return {
    windows: Object.keys(WINDOWS),
    legitimateMaxByWindow: LEGITIMATE_MAX_BY_WINDOW,
    ordinaryEligibilityFloor: {
      '1m': ordinaryEligibilityFloor('1m'),
      '10m': ordinaryEligibilityFloor('10m'),
      '1h': ordinaryEligibilityFloor('1h'),
      '24h': ordinaryEligibilityFloor('24h'),
      '7d': ordinaryEligibilityFloor('7d'),
    },
    alertFarmingCount: {
      '1m': alertFarmingCount('1m'),
      '10m': alertFarmingCount('10m'),
      '1h': alertFarmingCount('1h'),
      '24h': alertFarmingCount('24h'),
      '7d': alertFarmingCount('7d'),
    },
    effectiveMultiplierMax: EFFECTIVE_MULTIPLIER_MAX,
    championshipJackpotCeiling: CHAMPIONSHIP_JACKPOT_CEILING,
    perkBurst: PERK_BURST,
    prestigeAndSubscription: PRESTIGE_OR_SUBSCRIPTION_NOTE,
    ordinaryEarlyWarning: {
      unusualDaysRequired: 3,
      ordinaryCreditsPerUnusualDay: 8,
      belowOrdinarySoftMax: true,
    },
    monitoringOnly: true,
  };
}

module.exports = {
  currentWindowVelocity,
  historicalWindowVelocity,
  evaluateAccountVelocity,
  velocityPolicySummary,
  peakWindow,
  peakClassWindows,
  summarizeAmounts,
  dynamicThresholds,
  classifyEarning,
  earlyWarningFindings,
  unusualOrdinaryLine,
  isReconciliationSource,
};
