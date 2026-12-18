const { createMongoMarketStore } = require('./mongoMarketStore');
const { createResearchQueue } = require('./researchQueue');
const { setMarketResearchQueue } = require('./discoveryObserver');
const { resolveLiveProvider } = require('./webResearchProvider');
const { runDueRefreshes } = require('./researchScheduler');
const {
  isSavvyMarketWorkerEnabled,
  isSavvyMarketSchedulerEnabled,
  getSavvyMarketLimits,
} = require('../../config/savvyMarketDiscoveryConfig');
const { describeMarketDatabase, getRegisteredMarketModels } = require('./marketConnection');

async function ensureSavvyMarketIndexes() {
  const models = await getRegisteredMarketModels();
  for (const model of Object.values(models)) {
    await model.createIndexes();
  }
}

function startSavvyMarketBackground({ cron, withJobLease }) {
  if (!isSavvyMarketWorkerEnabled()) {
    console.log('[SavvyMarket] worker not started (SAVVY_MARKET_DISCOVERY_WORKER is off or the feature flag is off).');
    return;
  }

  const database = describeMarketDatabase();
  if (!database.ok) {
    console.error(`[SavvyMarket] worker not started: ${database.message}`);
    return;
  }

  const store = createMongoMarketStore();
  const limits = getSavvyMarketLimits();
  const queue = createResearchQueue({
    store,
    limits,
    allowFixtures: false,
    getProvider: () => resolveLiveProvider(),
  });
  queue.start();
  setMarketResearchQueue(queue);
  console.log('[SavvyMarket] bounded research worker started.');
  ensureSavvyMarketIndexes()
    .then(() => console.log('[SavvyMarket] indexes ensured (create-only).'))
    .catch((err) => console.error('[SavvyMarket] index ensure failed:', err?.message || err));

  if (!isSavvyMarketSchedulerEnabled()) {
    console.log('[SavvyMarket] scheduler not started. Weekly refresh waits for SAVVY_MARKET_DISCOVERY_SCHEDULER=true.');
    return;
  }

  cron.schedule('15 * * * *', () => {
    void withJobLease(
      'job:savvy_market_refresh',
      () => runDueRefreshes({ store, queue, provider: resolveLiveProvider(), runInline: false, limits }),
      { leaseMs: 10 * 60 * 1000 }
    ).catch((err) => {
      console.error('[SavvyMarket] scheduled refresh error:', err?.message || err);
    });
  });
  console.log('[SavvyMarket] due-refresh check scheduled hourly. Each tracked market refreshes 7 days after its last verified evidence.');
}

module.exports = { startSavvyMarketBackground };
