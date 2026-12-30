const path = require('path');
const { pathToFileURL } = require('url');
const mongoose = require('mongoose');
const SavvyAiGatewayUsage = require('../../models/SavvyAiGatewayUsage');
const SavvyAiGatewayBudget = require('../../models/SavvyAiGatewayBudget');

let corePromise = null;

function resolveCoreModulePath() {
  const candidates = [
    path.join(__dirname, '../../../packages/savvy-core/src/ai/index.js'),
    path.join(__dirname, '../../packages/savvy-core/src/ai/index.js'),
    path.join(__dirname, '../../lib/savvyCoreAi/index.js'),
  ];
  const fs = require('fs');
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) {
    throw new Error('Savvy Core AI module is not available in this runtime');
  }
  return found;
}

function loadCore() {
  if (!corePromise) {
    corePromise = import(pathToFileURL(resolveCoreModulePath()).href);
  }
  return corePromise;
}

function mongoReady() {
  return mongoose.connection && mongoose.connection.readyState === 1;
}

async function createMongoBudgetStore(core) {
  const memory = core.createMemoryBudgetStore();
  if (!mongoReady()) return memory;

  async function loadMonth() {
    const month = core.monthKey();
    const row = await SavvyAiGatewayBudget.findOneAndUpdate(
      { month },
      { $setOnInsert: { month, spentUsd: 0, reservedUsd: 0, testingSpentUsd: 0, requests: 0 } },
      { upsert: true, new: true }
    ).lean();
    return row;
  }

  return {
    snapshot: memory.snapshot,
    async reserve({ estimatedUsd = 0, purpose = 'operating' } = {}) {
      const month = core.monthKey();
      const estimate = Math.max(0, Number(estimatedUsd) || 0);
      const ceiling = core.ceilingForPurpose(purpose);
      await loadMonth();
      const updated = await SavvyAiGatewayBudget.findOneAndUpdate(
        {
          month,
          $expr: {
            $lte: [{ $add: ['$spentUsd', '$reservedUsd', estimate] }, ceiling],
          },
        },
        { $inc: { reservedUsd: estimate } },
        { new: true }
      );
      if (!updated) {
        const err = new Error('AI budget ceiling reached');
        err.code = 'AI_BUDGET_EXCEEDED';
        err.status = 402;
        throw err;
      }
      return { reservedUsd: estimate, purpose };
    },
    async settle({ reservedUsd = 0, actualUsd = 0, purpose = 'operating' } = {}) {
      const month = core.monthKey();
      const reserved = Math.max(0, Number(reservedUsd) || 0);
      const actual = Math.max(0, Number(actualUsd) || 0);
      await SavvyAiGatewayBudget.findOneAndUpdate(
        { month },
        {
          $inc: {
            reservedUsd: -reserved,
            spentUsd: actual,
            requests: 1,
            testingSpentUsd: purpose === 'testing' ? actual : 0,
          },
        },
        { upsert: true }
      );
      return this.snapshot();
    },
    async release({ reservedUsd = 0 } = {}) {
      const month = core.monthKey();
      await SavvyAiGatewayBudget.findOneAndUpdate(
        { month },
        { $inc: { reservedUsd: -Math.max(0, Number(reservedUsd) || 0) } }
      );
      return this.snapshot();
    },
    async read() {
      const row = await loadMonth();
      return {
        month: row.month,
        spentUsd: row.spentUsd,
        reservedUsd: Math.max(0, row.reservedUsd),
        testingSpentUsd: row.testingSpentUsd,
        requests: row.requests,
        remainingOperatingUsd: Math.max(0, core.OPERATING_CEILING_USD - row.spentUsd - Math.max(0, row.reservedUsd)),
      };
    },
  };
}

async function persistUsage(result) {
  if (!mongoReady() || !result) return;
  try {
    await SavvyAiGatewayUsage.create({
      month: new Date().toISOString().slice(0, 7),
      task: result.task,
      purpose: result.purpose || 'operating',
      source: result.source,
      model: result.model,
      generationId: result.generationId || null,
      fallbackReason: result.fallbackReason ? String(result.fallbackReason).replace(/vck_[A-Za-z0-9]+/g, '[redacted]') : null,
      promptTokens: result.usage?.promptTokens || 0,
      completionTokens: result.usage?.completionTokens || 0,
      costUsd: result.usage?.costUsd || 0,
      latencyMs: result.latencyMs || 0,
      cacheHit: Boolean(result.cacheHit),
      duplicatePrevented: Boolean(result.duplicatePrevented),
    });
  } catch (err) {
    console.warn('[savvy-ai] usage persist skipped:', err?.message || 'unknown');
  }
}

let runtimePromise = null;
let mongoBudgetBound = false;

async function getRuntime() {
  if (!runtimePromise) {
    runtimePromise = (async () => {
      const core = await loadCore();
      const budget = await createMongoBudgetStore(core);
      mongoBudgetBound = mongoReady();
      const cache = core.createMemoryCache();
      return { core, budget, cache };
    })();
  }
  const runtime = await runtimePromise;
  if (!mongoBudgetBound && mongoReady()) {
    runtime.budget = await createMongoBudgetStore(runtime.core);
    mongoBudgetBound = true;
  }
  return runtime;
}

async function runTask(task, input, options = {}) {
  const runtime = await getRuntime();
  const result = await runtime.core.runAiTask(task, input, {
    ...options,
    budget: runtime.budget,
    cache: runtime.cache,
    allowPaid: false,
  });
  await persistUsage(result);
  return result;
}

async function getStatus() {
  const runtime = await getRuntime();
  const budget = runtime.budget.read ? await runtime.budget.read() : runtime.budget.snapshot();
  let credits = null;
  if (runtime.core.isGatewayConfigured()) {
    try {
      credits = await runtime.core.fetchGatewayCredits();
    } catch (err) {
      credits = { error: err.code || 'credits_unavailable' };
    }
  }
  return {
    configured: runtime.core.isGatewayConfigured(),
    freeTierOnly: true,
    operatingCeilingUsd: runtime.core.OPERATING_CEILING_USD,
    testingReserveUsd: runtime.core.TESTING_RESERVE_USD,
    monthlyFreeCreditUsd: runtime.core.MONTHLY_FREE_CREDIT_USD,
    budget,
    credits: credits
      ? {
          balance: credits.balance ?? null,
          totalUsed: credits.total_used ?? null,
          error: credits.error || null,
        }
      : null,
    models: runtime.core.FREE_TIER_MODELS.map((model) => ({
      id: model.id,
      tier: model.tier,
      strengths: model.strengths,
    })),
  };
}

async function getRecentUsage(limit = 50) {
  if (!mongoReady()) {
    const runtime = await getRuntime();
    return runtime.core.getAiUsageLog().slice(-limit).reverse();
  }
  return SavvyAiGatewayUsage.find({}).sort({ createdAt: -1 }).limit(limit).lean();
}

module.exports = {
  loadCore,
  runTask,
  getStatus,
  getRecentUsage,
};
