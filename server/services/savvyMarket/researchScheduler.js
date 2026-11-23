/**
 * Weekly refresh selection. The caller must already hold a scheduler lease.
 * This does not start itself from a browser timer.
 */

const { getSavvyMarketLimits } = require('../../config/savvyMarketDiscoveryConfig');
const { normalizeQuery } = require('./queryNormalizer');

async function runDueRefreshes({ store, queue, runInline, provider, now = new Date(), limits, deps = {} }) {
  const batch = (limits || getSavvyMarketLimits()).schedulerBatch;
  const due = await store.findDueTracked(now, batch);
  const started = [];
  for (const entity of due) {
    const normalized = normalizeQuery(entity.canonicalName, { region: entity.region });
    const subjectKey = entity.canonicalKey || normalized.subjectKey;
    const active = await store.findActiveJob(subjectKey);
    if (active) {
      started.push({ entityId: entity.id, jobId: active.id, created: false });
      continue;
    }
    const jobInput = {
      subjectKey,
      normalizedQuery: {
        ...normalized,
        canonicalKey: entity.canonicalKey,
        subjectKey,
        raw: entity.canonicalName,
        category: entity.category,
        support: 'supported',
        brand: entity.brand,
        model: entity.model,
        attributes: entity.attributes,
        region: entity.region,
        currency: entity.currency,
        industry: entity.industry,
        productType: entity.category,
      },
      entityId: entity.id,
      trigger: 'weekly_refresh',
    };
    const created = await store.createJob(jobInput);
    if (created.created && runInline) {
      const { runResearchJob } = require('./researchOrchestrator');
      await runResearchJob(created.job.id, { store, provider, limits, allowFixtures: deps.allowFixtures });
    } else if (created.created && queue) {
      queue.enqueue(created.job.id);
    }
    started.push({ entityId: entity.id, jobId: created.job.id, created: created.created });
  }
  return { due: due.length, started };
}

module.exports = { runDueRefreshes };
