const { normalizeQuery } = require('./queryNormalizer');
const { resolveLiveProvider, publicProviderStatus } = require('./webResearchProvider');
const { runResearchJob, uiStatusForJob } = require('./researchOrchestrator');
const { buildComparison } = require('./comparisonPresenter');
const {
  isSavvyMarketDiscoveryEnabled,
  isSavvyMarketWorkerEnabled,
  getSavvyMarketLimits,
} = require('../../config/savvyMarketDiscoveryConfig');
const { UI_STATUS } = require('./constants');
const { describeProviderConfiguration } = require('./providerConfiguration');

function isFresh(entity, now, freshnessMs) {
  if (!entity?.lastVerifiedAt) return false;
  return now.getTime() - new Date(entity.lastVerifiedAt).getTime() <= freshnessMs;
}

async function searchMarket(input, deps) {
  const enabled = deps.isEnabled ? deps.isEnabled() : isSavvyMarketDiscoveryEnabled();
  if (!enabled) {
    return {
      httpStatus: 404,
      body: {
        success: false,
        code: 'market_discovery_disabled',
        message: 'Savvy Scout Market Discovery is disabled.',
      },
    };
  }

  const now = input.now ? new Date(input.now) : new Date();
  const limits = deps.limits || getSavvyMarketLimits();
  const normalized = normalizeQuery(input.query, {
    region: input.region,
    checkIn: input.checkIn,
    checkOut: input.checkOut,
    occupancy: input.occupancy,
  });
  const store = deps.store;
  await store.recordDemand({
    subjectKey: normalized.subjectKey,
    normalizedSubject: normalized.normalizedSubject,
    category: normalized.category,
    locale: input.locale || 'en-US',
    now: now.toISOString(),
  });

  if (normalized.support === 'ambiguous') {
    return {
      httpStatus: 200,
      body: {
        success: true,
        uiStatus: UI_STATUS.unavailable,
        outcome: 'ambiguous',
        cache: 'miss',
        message: normalized.warnings[0],
        normalized,
        job: null,
        comparison: null,
      },
    };
  }

  if (normalized.support !== 'supported') {
    return {
      httpStatus: 200,
      body: {
        success: true,
        uiStatus: UI_STATUS.unavailable,
        outcome: 'unsupported_category',
        cache: 'miss',
        message: normalized.warnings[0],
        normalized,
        job: null,
        comparison: null,
      },
    };
  }

  const provider = deps.provider || resolveLiveProvider();
  const entity = await store.findEntityByKey(normalized.canonicalKey);
  const existingOffers = entity ? await store.listOffers(entity.id) : [];
  const hasIntelligence = Boolean(entity && (existingOffers.length || entity.tracked));
  const fresh = Boolean(hasIntelligence && isFresh(entity, now, limits.freshnessMs));
  const stale = Boolean(hasIntelligence && !fresh);

  if (fresh && !input.forceRefresh) {
    const comparison = await buildComparison(store, entity, { stale: false, now });
    return {
      httpStatus: 200,
      body: {
        success: true,
        uiStatus: UI_STATUS.ready,
        outcome: 'cache_hit',
        cache: 'hit',
        message: 'Saved market intelligence is still within the freshness window.',
        normalized,
        job: null,
        comparison,
        provider: publicProviderStatus(provider),
      },
    };
  }

  const cachedComparison = stale ? await buildComparison(store, entity, { stale: true, now }) : null;

  if (normalized.comparisonBlocked) {
    return {
      httpStatus: 200,
      body: {
        success: true,
        uiStatus: UI_STATUS.unavailable,
        outcome: 'insufficient_data',
        cache: stale ? 'stale' : 'miss',
        message: normalized.warnings[0],
        normalized,
        job: null,
        comparison: cachedComparison,
        provider: publicProviderStatus(provider),
      },
    };
  }

  const providerOk = provider.configured && provider.supports(normalized.category);
  if (!providerOk) {
    const message = provider.unsupportedMessage
      ? provider.unsupportedMessage(normalized.category)
      : 'Research provider not configured';
    return {
      httpStatus: 200,
      body: {
        success: true,
        uiStatus: UI_STATUS.unavailable,
        outcome: 'provider_unconfigured',
        cache: stale ? 'stale' : 'miss',
        message,
        normalized,
        job: null,
        comparison: cachedComparison,
        provider: publicProviderStatus(provider),
      },
    };
  }

  const createdJob = await store.createJob({
    subjectKey: normalized.subjectKey,
    normalizedQuery: normalized,
    entityId: entity?.id || null,
    trigger: input.forceRefresh ? 'refresh' : 'search',
  });

  if (createdJob.created && deps.runInline) {
    await runResearchJob(createdJob.job.id, {
      ...deps,
      provider,
      allowFixtures: provider.testOnly === true && deps.allowFixtures !== false,
    });
  } else if (createdJob.created && deps.queue) {
    deps.queue.enqueue(createdJob.job.id);
  }

  const job = await store.getJob(createdJob.job.id);
  const resolvedEntity = job.entityId ? await store.getEntity(job.entityId) : entity;
  const comparison =
    job.status === 'completed' && resolvedEntity
      ? await buildComparison(store, resolvedEntity, { stale: false, now })
      : cachedComparison;

  return {
    httpStatus: 200,
    body: {
      success: true,
      uiStatus: uiStatusForJob(job, { cacheHit: false }),
      outcome: stale ? 'stale_refresh' : createdJob.created ? 'research_started' : 'research_joined',
      cache: stale ? 'stale' : 'miss',
      message: stale
        ? 'Showing saved intelligence while a refresh runs. The age is labeled on the result.'
        : createdJob.created
          ? 'No fresh saved intelligence. A research job was created.'
          : 'An active research job already exists for this market.',
      normalized,
      job: publicJob(job),
      comparison,
      workerRunning: Boolean(deps.workerRunning),
      provider: publicProviderStatus(provider),
    },
  };
}

function publicJob(job) {
  if (!job) return null;
  return {
    id: job.id,
    status: job.status,
    uiStatus: uiStatusForJob(job),
    stages: job.stages || [],
    error: job.error,
    warnings: job.warnings || [],
    attempts: job.attempts,
    entityId: job.entityId,
    createdAt: job.createdAt,
    completedAt: job.completedAt,
    nextRefreshAt: job.nextRefreshAt,
  };
}

async function getJobView(store, id) {
  const job = await store.getJob(id);
  if (!job) return null;
  const entity = job.entityId ? await store.getEntity(job.entityId) : null;
  const comparison =
    entity && (job.status === 'completed' || job.status === 'unavailable')
      ? await buildComparison(store, entity)
      : null;
  return { job: publicJob(job), comparison, uiStatus: uiStatusForJob(job) };
}

async function buildAdminDiagnostics(store, { query, jobId } = {}) {
  const provider = resolveLiveProvider();
  const normalized = query ? normalizeQuery(query) : null;
  const entity = normalized ? await store.findEntityByKey(normalized.canonicalKey) : null;
  const job = jobId ? await store.getJob(jobId) : null;
  const offers = entity ? await store.listOffers(entity.id) : [];
  const relationships = entity ? await store.listRelationships(entity.id) : [];
  const counts = store.counts ? await store.counts() : null;
  return {
    query: query || null,
    normalized,
    cache: entity ? 'hit' : 'miss',
    entity,
    job: job ? publicJob(job) : null,
    provider: publicProviderStatus(provider),
    providerConfiguration: describeProviderConfiguration(),
    discoveredEntities: counts?.entities ?? null,
    competitors: relationships.filter((row) => row.relationshipType !== 'related_accessory').length,
    evidenceCount: offers.length,
    lastRefresh: entity?.lastVerifiedAt || null,
    nextScheduledRefresh: entity?.nextRefreshAt || job?.nextRefreshAt || null,
    errors: job?.error ? [job.error] : [],
    warnings: [...(normalized?.warnings || []), ...(job?.warnings || [])],
    workerEnabled: isSavvyMarketWorkerEnabled(),
  };
}

module.exports = {
  searchMarket,
  getJobView,
  publicJob,
  buildAdminDiagnostics,
  isFresh,
};
