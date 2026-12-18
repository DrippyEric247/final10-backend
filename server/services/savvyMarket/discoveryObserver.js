/**
 * Fire-and-forget hooks from live marketplace Browse search → shared intelligence network.
 * Never blocks search responses; aggregates demand without user identifiers.
 */

const { normalizeQuery } = require('./queryNormalizer');
const { createMongoMarketStore } = require('./mongoMarketStore');
const { describeMarketDatabase } = require('./marketConnection');
const {
  isSavvyMarketNetworkObserveEnabled,
  getSavvyMarketLimits,
} = require('../../config/savvyMarketDiscoveryConfig');
const { identifyCollectible } = require('./collectorIntelligence/productIdentity');

let storeSingleton = null;
let researchQueue = null;

function getStore() {
  if (!storeSingleton) storeSingleton = createMongoMarketStore();
  return storeSingleton;
}

function setMarketResearchQueue(queue) {
  researchQueue = queue || null;
}

function isFresh(entity, now, freshnessMs) {
  if (!entity?.lastVerifiedAt) return false;
  return now.getTime() - new Date(entity.lastVerifiedAt).getTime() <= freshnessMs;
}

async function observeMarketplaceSearch({ query, categoryId, locale = 'en-US', listings = [], huntBrand = '', huntModel = '' }) {
  if (!isSavvyMarketNetworkObserveEnabled()) return { skipped: 'disabled' };
  const database = describeMarketDatabase();
  if (!database.ok) return { skipped: 'database_unavailable' };

  const q = String(query || '').trim();
  if (q.length < 2) return { skipped: 'short_query' };

  const now = new Date();
  const limits = getSavvyMarketLimits();
  const normalized = normalizeQuery(q, { category: categoryId });
  const store = getStore();

  await store.recordDemand({
    subjectKey: normalized.subjectKey,
    normalizedSubject: normalized.normalizedSubject,
    category: normalized.category,
    locale,
    now: now.toISOString(),
  });

  const brandName = String(huntBrand || '').replace(/\s+/g, ' ').trim();
  const modelName = String(huntModel || '').replace(/\s+/g, ' ').trim();
  if (brandName || modelName) {
    const identity = [brandName, modelName].filter(Boolean).join(' ');
    await store.recordDemand({
      subjectKey: `hunt:${identity.toLowerCase()}`.slice(0, 180),
      normalizedSubject: identity,
      category: normalized.category || 'hunt',
      locale,
      now: now.toISOString(),
    });
  }

  const productsSeen = [];
  const sample = (Array.isArray(listings) ? listings : []).slice(0, 8);
  for (const row of sample) {
    const title = String(row?.title || '').trim();
    if (title.length < 8) continue;
    const identity = identifyCollectible(title);
    if (identity?.identityKey && identity.specificity === 'exact') {
      productsSeen.push(identity.identityKey);
    }
  }

  if (normalized.support !== 'supported' || normalized.comparisonBlocked) {
    return { observed: true, demandRecorded: true, researchQueued: false, productsSeen: productsSeen.length };
  }

  const entity = await store.findEntityByKey(normalized.canonicalKey);
  const existingOffers = entity ? await store.listOffers(entity.id) : [];
  const hasIntelligence = Boolean(entity && (existingOffers.length || entity.tracked));
  const fresh = Boolean(hasIntelligence && isFresh(entity, now, limits.freshnessMs));
  if (fresh) {
    return { observed: true, demandRecorded: true, researchQueued: false, cache: 'fresh', productsSeen: productsSeen.length };
  }

  const createdJob = await store.createJob({
    subjectKey: normalized.subjectKey,
    normalizedQuery: normalized,
    entityId: entity?.id || null,
    trigger: 'marketplace_search',
  });

  if (createdJob.created && researchQueue) {
    researchQueue.enqueue(createdJob.job.id);
  }

  return {
    observed: true,
    demandRecorded: true,
    researchQueued: Boolean(createdJob.created),
    jobId: createdJob.job?.id || null,
    productsSeen: productsSeen.length,
  };
}

function scheduleMarketplaceDiscoveryObserve(input) {
  setImmediate(() => {
    observeMarketplaceSearch(input).catch((err) => {
      console.warn('[SavvyMarket] marketplace observe failed:', err?.message || err);
    });
  });
}

module.exports = {
  observeMarketplaceSearch,
  scheduleMarketplaceDiscoveryObserve,
  setMarketResearchQueue,
};