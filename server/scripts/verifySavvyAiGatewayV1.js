/**
 * Live Savvy Core AI Gateway V1 verification.
 * Never prints API keys. Uses AI_GATEWAY_API_KEY from the environment.
 */
const { pathToFileURL } = require('url');
const path = require('path');
const fs = require('fs');

function resolveCore() {
  const candidates = [
    path.join(__dirname, '../../packages/savvy-core/src/ai/index.js'),
    path.join(__dirname, '../lib/savvyCoreAi/index.js'),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('Savvy Core AI module missing');
  return import(pathToFileURL(found).href);
}

function summarize(label, result) {
  return {
    label,
    source: result.source,
    fallbackReason: result.fallbackReason,
    cacheHit: result.cacheHit,
    duplicatePrevented: result.duplicatePrevented,
    model: result.model,
    latencyMs: result.latencyMs,
    usage: result.usage,
    result: result.result,
  };
}

async function main() {
  const core = await resolveCore();
  const report = {
    configured: core.isGatewayConfigured(),
    creditsBefore: null,
    creditsAfter: null,
    connectivity: null,
    cases: [],
    cache: null,
    budget: null,
    fallback: null,
    totals: { requests: 0, costUsd: 0, promptTokens: 0, completionTokens: 0 },
  };

  if (!report.configured) {
    throw new Error('AI_GATEWAY_API_KEY is not configured in this environment');
  }

  const creditsBefore = await core.fetchGatewayCredits();
  report.creditsBefore = {
    balance: creditsBefore.balance ?? null,
    totalUsed: creditsBefore.total_used ?? null,
  };

  const budget = core.createMemoryBudgetStore();
  const cache = core.createMemoryCache();
  const opts = { budget, cache, purpose: 'testing', allowPaid: false };

  const pause = () => new Promise((resolve) => setTimeout(resolve, 1200));

  const connectivity = await core.understandSearchIntent({ query: 'ps5 console' }, opts);
  report.connectivity = summarize('connectivity', connectivity);
  await pause();

  const identify = await core.identifyProduct({ title: 'Sony PlayStation 5 Disc Console' }, opts);
  report.cases.push(summarize('product_identify', identify));
  await pause();

  const intent = await core.understandSearchIntent(
    { query: 'jordan 1 size 10 under $180 authentic' },
    opts
  );
  report.cases.push(summarize('search_intent', intent));
  await pause();

  const accessory = await core.classifyListing(
    { title: 'Sony PS5 DualSense charging dock only' },
    opts
  );
  report.cases.push(summarize('classify_accessory', accessory));
  await pause();

  const replica = await core.classifyListing(
    { title: 'Air Jordan 1 replica unauthorized 1:1' },
    opts
  );
  report.cases.push(summarize('classify_replica', replica));
  await pause();

  const complete = await core.classifyListing(
    { title: 'Sony PlayStation 5 Disc Console' },
    opts
  );
  report.cases.push(summarize('classify_complete', complete));
  await pause();

  const evidence = {
    itemId: 'v1|live-test|0',
    price: 199.99,
    marketValue: 249.99,
    bidCount: 2,
    condition: 'Used',
  };
  const explain = await core.explainBestMove({ evidence }, opts);
  report.cases.push(summarize('best_move_explain', explain));

  const cached = await core.identifyProduct({ title: 'Sony PlayStation 5 Disc Console' }, opts);
  report.cache = {
    cacheHit: cached.cacheHit,
    source: cached.source,
    model: cached.model,
  };

  const exhausted = core.createMemoryBudgetStore({ spentUsd: 4.5 });
  let budgetBlocked = false;
  try {
    await exhausted.reserve({ estimatedUsd: 0.01, purpose: 'operating' });
  } catch (err) {
    budgetBlocked = err.code === 'AI_BUDGET_EXCEEDED';
  }
  const testingReserve = await exhausted.reserve({ estimatedUsd: 0.01, purpose: 'testing' });
  report.budget = {
    operatingBlockedAtCeiling: budgetBlocked,
    testingReserveAllowed: testingReserve.reservedUsd === 0.01,
    snapshot: exhausted.snapshot(),
  };

  const savedKey = process.env.AI_GATEWAY_API_KEY;
  delete process.env.AI_GATEWAY_API_KEY;
  const fallback = await core.identifyProduct(
    { title: 'Sony PlayStation 5 Disc Console' },
    { budget: core.createMemoryBudgetStore(), cache: core.createMemoryCache() }
  );
  process.env.AI_GATEWAY_API_KEY = savedKey;
  report.fallback = summarize('unconfigured_fallback', fallback);

  const liveResults = [connectivity, identify, intent, accessory, replica, complete, explain];
  for (const row of liveResults) {
    if (row.source === 'ai_gateway' && !row.cacheHit) {
      report.totals.requests += 1;
      report.totals.costUsd += Number(row.usage?.costUsd || 0);
      report.totals.promptTokens += Number(row.usage?.promptTokens || 0);
      report.totals.completionTokens += Number(row.usage?.completionTokens || 0);
    }
  }

  const creditsAfter = await core.fetchGatewayCredits();
  report.creditsAfter = {
    balance: creditsAfter.balance ?? null,
    totalUsed: creditsAfter.total_used ?? null,
  };

  report.accuracy = {
    identifyPs5: /playstation\s*5|ps5/i.test(String(identify.result?.model || '')),
    intentJordan: /jordan/i.test(String(intent.result?.brand || intent.result?.model || '')),
    intentSize10: String(intent.result?.size || '') === '10',
    accessory: accessory.result?.accessory === true,
    replica: replica.result?.replica === true,
    complete: complete.result?.completeProduct === true,
    bestMoveNoFabrication: explain.result?.fabricated === false
      && !/\$\s*399/.test(String(explain.result?.explanation || '')),
    cacheHit: cached.cacheHit === true,
    nativeFallback: fallback.source === 'savvy_native',
  };

  const serialized = JSON.stringify(report, null, 2);
  if (!core.assertNoSecrets(serialized)) {
    throw new Error('Verification report contained a secret');
  }
  console.log(serialized);
}

main().catch((err) => {
  console.error(String(err && err.message ? err.message : err).replace(/vck_[A-Za-z0-9]+/g, '[redacted]'));
  process.exit(1);
});
