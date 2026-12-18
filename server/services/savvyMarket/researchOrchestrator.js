/**
 * Research job stages. A job is completed only after the required stages
 * succeed and at least one verified observation is stored.
 */

const { REQUIRED_SUCCESS_STAGES, UI_STATUS } = require('./constants');
const { validateMarketHit } = require('./evidenceValidator');
const { discoverCompetitors } = require('./competitorDiscovery');
const { estimateMarketValue } = require('./marketValueEstimator');
const { extractListingIdentity } = require('./listingIdentity');
const { getSavvyMarketLimits } = require('../../config/savvyMarketDiscoveryConfig');

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error('Research job timed out.');
      err.code = 'JOB_TIMEOUT';
      reject(err);
    }, ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

function canonicalNameFrom(normalized) {
  if (normalized.category === 'vehicle') {
    return [normalized.attributes.year, normalized.brand, normalized.model].filter(Boolean).join(' ');
  }
  if (normalized.category === 'microphone' && normalized.model) {
    return [normalized.brand, normalized.model, 'microphone'].filter(Boolean).join(' ');
  }
  return normalized.normalizedSubject;
}

async function saveHit(store, entity, hit) {
  const [offer] = await store.insertOffers([
    {
      entityId: entity.id,
      seller: hit.seller,
      price: hit.price,
      currency: hit.currency,
      condition: hit.condition,
      fees: null,
      availability: hit.availability,
      sourceUrl: hit.sourceUrl,
      providerId: hit.providerId,
      observedAt: hit.observedAt,
      lastVerifiedAt: hit.observedAt,
      offerType: hit.offerType,
      evidenceType: hit.evidenceType,
      verificationStatus: hit.verificationStatus,
      retentionStatus: hit.retentionStatus,
      listingStatus: hit.listingStatus || null,
      provenance: hit.provenance || null,
    },
  ]);
  const [observation] = await store.insertObservations([
    {
      entityId: entity.id,
      metric: hit.metric,
      value: hit.price,
      unit: hit.currency,
      region: entity.region,
      condition: hit.condition,
      sampleSize: 1,
      sourceIds: [offer.id],
      sourceUrl: hit.sourceUrl,
      providerId: hit.providerId,
      observedAt: hit.observedAt,
      evidenceType: hit.evidenceType,
      verificationStatus: hit.verificationStatus,
      retentionStatus: hit.retentionStatus,
      offerType: hit.offerType,
      currency: hit.currency,
      price: hit.price,
      listingStatus: hit.listingStatus || null,
      provenance: hit.provenance || null,
    },
  ]);
  return { offer, observation };
}

async function executeResearch(job, deps) {
  const store = deps.store;
  const limits = deps.limits || getSavvyMarketLimits();
  const provider = deps.provider;
  const normalized = job.normalizedQuery;
  const stages = [];
  const warnings = [...(normalized.warnings || [])];

  const mark = async (name, state, detail) => {
    stages.push({ name, state, at: new Date().toISOString(), detail: detail || null });
    await store.updateJob(job.id, { stages: stages.slice(), warnings: warnings.slice() });
  };

  if (!provider || !provider.configured || !provider.supports(normalized.category)) {
    await mark('discover_target', 'failed', 'provider_not_configured');
    await store.updateJob(job.id, {
      status: 'unavailable',
      error: 'Research provider not configured',
      completedAt: new Date().toISOString(),
      warnings,
    });
    return store.getJob(job.id);
  }

  if (provider.testOnly && deps.allowFixtures !== true) {
    await mark('discover_target', 'failed', 'fixture_provider_blocked');
    await store.updateJob(job.id, {
      status: 'unavailable',
      error: 'Research provider not configured',
      completedAt: new Date().toISOString(),
    });
    return store.getJob(job.id);
  }

  let callsUsed = 0;
  await mark('discover_target', 'running');
  let rawHits = [];
  try {
    rawHits = await provider.search({
      query: normalized.raw,
      limit: limits.maxResultsPerSearch,
      callsUsed,
      category: normalized.category,
    });
    callsUsed += 1;
    await mark('discover_target', 'succeeded', `sources:${callsUsed}`);
  } catch (err) {
    await mark('discover_target', 'failed', err.message);
    throw err;
  }

  const validated = [];
  const rejected = [];
  for (const hit of rawHits || []) {
    const result = validateMarketHit(hit, { allowFixtures: Boolean(provider.testOnly) });
    if (result.ok) validated.push(result.observation);
    else rejected.push(result.errors.join(','));
  }
  if (rejected.length) warnings.push(`${rejected.length} result(s) failed evidence validation and were not saved.`);

  await mark('discover_competitors', 'running');
  let discovered = discoverCompetitors(validated, normalized, limits);
  if (discovered.competitors.length < 3 && discovered.targetHits.length > 0 && callsUsed < limits.sourceBudget) {
    const qualifier = [normalized.attributes?.usage, normalized.attributes?.connection].filter(Boolean).join(' ');
    const extraQuery = [qualifier, normalized.productType].filter(Boolean).join(' ').trim();
    if (
      qualifier &&
      extraQuery &&
      extraQuery !== normalized.raw.toLowerCase() &&
      callsUsed < limits.sourceBudget
    ) {
      try {
        const extra = await provider.search({
          query: extraQuery,
          limit: limits.maxResultsPerSearch,
          callsUsed,
          category: normalized.category,
        });
        callsUsed += 1;
        const extraValid = [];
        for (const hit of extra || []) {
          const result = validateMarketHit(hit, { allowFixtures: Boolean(provider.testOnly) });
          if (result.ok) extraValid.push(result.observation);
        }
        discovered = discoverCompetitors([...validated, ...extraValid], normalized, limits);
        warnings.push('A second bounded search was used to look for alternatives.');
      } catch (err) {
        warnings.push(`Competitor search stopped: ${err.message}`);
      }
    }
  }
  warnings.push(...discovered.warnings);
  await mark('discover_competitors', 'succeeded', `competitors:${discovered.competitors.length}`);

  await mark('verify_evidence', 'running');
  const categoryDiscovery = Boolean(normalized.attributes?.generic);
  const verifiedInputs = discovered.targetHits.length + discovered.competitors.length;
  if (!verifiedInputs || (!categoryDiscovery && !discovered.targetHits.length)) {
    await mark('verify_evidence', 'failed', 'no_target_evidence');
    await store.updateJob(job.id, {
      status: 'unavailable',
      error: 'Not enough authorized evidence matched this search.',
      warnings,
      completedAt: new Date().toISOString(),
      stages,
    });
    return store.getJob(job.id);
  }
  await mark('verify_evidence', 'succeeded', `verified:${verifiedInputs}`);

  await mark('persist', 'running');
  const entity = await store.upsertEntity({
    canonicalKey: normalized.canonicalKey,
    canonicalName: canonicalNameFrom(normalized),
    aliases: [normalized.raw],
    category: normalized.category,
    industry: normalized.industry,
    brand: normalized.brand,
    model: normalized.model,
    attributes: normalized.attributes,
    region: normalized.region,
    currency: normalized.currency,
  });

  const savedTarget = [];
  for (const hit of discovered.targetHits) {
    savedTarget.push(await saveHit(store, entity, hit));
  }

  for (const row of [...discovered.competitors, ...discovered.accessories]) {
    const identity = extractListingIdentity(row.hit.title, {
      category: normalized.category,
      region: normalized.region,
      condition: row.hit.condition,
    });
    if (!identity.valid) {
      warnings.push(`Skipped unvalidated listing identity: ${row.hit.title.slice(0, 80)}`);
      continue;
    }
    const sameProduct = identity.role === 'product'
      && String(normalized.brand || '').toLowerCase() === identity.brand
      && String(normalized.model || '').toUpperCase() === identity.model;
    if (sameProduct) continue;
    const relationshipType = identity.role === 'accessory' ? 'related_accessory' : row.relationshipType;
    const related = await store.upsertEntity({
      canonicalKey: identity.canonicalKey,
      canonicalName: identity.canonicalName,
      aliases: [row.hit.title],
      category: normalized.category,
      industry: normalized.industry,
      brand: identity.brand,
      model: identity.model,
      attributes: {
        variant: identity.variant,
        condition: identity.condition,
        role: identity.role,
        accessory: identity.accessory,
        validated: true,
        comparableToTarget: identity.role === 'product',
      },
      region: normalized.region,
      currency: row.hit.currency,
    });
    const saved = await saveHit(store, related, row.hit);
    if (!saved.observation?.id) continue;
    await store.upsertRelationship({
      entityId: entity.id,
      relatedEntityId: related.id,
      relationshipType,
      rationale: row.rationale,
      evidenceIds: [saved.observation.id],
    });
  }

  const observations = await store.listObservations(entity.id);
  const estimate = estimateMarketValue(observations, { ...entity, attributes: entity.attributes, region: entity.region });
  if (estimate.available) {
    await store.insertSnapshot({
      entityId: entity.id,
      region: entity.region,
      condition: estimate.condition,
      estimate: estimate.estimate,
      lowerBound: estimate.lowerBound,
      upperBound: estimate.upperBound,
      currency: estimate.currency,
      method: estimate.method,
      dataQuality: estimate.dataQuality,
      sampleSize: estimate.sampleSize,
      offerType: estimate.offerType,
      observedFrom: estimate.observedFrom,
      observedTo: estimate.observedTo,
      profiles: estimate.profiles,
      createdAt: new Date().toISOString(),
    });
  }
  await mark('estimate', 'succeeded', estimate.available ? 'estimate_saved' : 'estimate_withheld');

  const tracked = await store.markTracked(entity.id, new Date());
  await mark('persist', 'succeeded');

  const stageNames = stages.filter((stage) => stage.state === 'succeeded').map((stage) => stage.name);
  const savedRelated = discovered.competitors.length + discovered.accessories.length;
  const requiredOk = REQUIRED_SUCCESS_STAGES.every((name) => stageNames.includes(name));
  if (!requiredOk || (savedTarget.length < 1 && savedRelated < 1)) {
    await store.updateJob(job.id, {
      status: 'unavailable',
      entityId: entity.id,
      error: 'Required research stages did not all succeed.',
      warnings,
      completedAt: new Date().toISOString(),
      stages,
    });
    return store.getJob(job.id);
  }

  await store.updateJob(job.id, {
    status: 'completed',
    entityId: entity.id,
    error: null,
    warnings,
    completedAt: new Date().toISOString(),
    nextRefreshAt: tracked?.nextRefreshAt || null,
    stages,
  });
  return store.getJob(job.id);
}

async function runResearchJob(jobId, deps) {
  const limits = deps.limits || getSavvyMarketLimits();
  const existing = await deps.store.getJob(jobId);
  if (!existing) return null;
  if (existing.status === 'completed' || existing.status === 'unavailable' || existing.status === 'failed') {
    return existing;
  }
  const attempts = (existing.attempts || 0) + 1;
  await deps.store.updateJob(jobId, { status: 'running', attempts });
  try {
    return await withTimeout(executeResearch({ ...existing, attempts }, deps), limits.jobTimeoutMs);
  } catch (err) {
    const latest = await deps.store.getJob(jobId);
    if (attempts < limits.maxAttempts) {
      await deps.store.updateJob(jobId, {
        status: 'queued',
        error: err.message,
      });
      return deps.store.getJob(jobId);
    }
    await deps.store.updateJob(jobId, {
      status: 'failed',
      error: err.message,
      completedAt: new Date().toISOString(),
      stages: latest?.stages || [],
    });
    return deps.store.getJob(jobId);
  }
}

function uiStatusForJob(job, { cacheHit = false } = {}) {
  if (cacheHit) return UI_STATUS.ready;
  if (!job) return UI_STATUS.checking;
  if (job.status === 'completed') return UI_STATUS.ready;
  if (job.status === 'failed' || job.status === 'unavailable') return UI_STATUS.unavailable;
  const running = [...(job.stages || [])].reverse().find((stage) => stage.state === 'running');
  const name = running?.name;
  if (name === 'discover_competitors') return UI_STATUS.competitors;
  if (name === 'verify_evidence' || name === 'persist' || name === 'estimate') return UI_STATUS.verifying;
  if (name === 'discover_target') return UI_STATUS.researching;
  if (job.status === 'queued') return UI_STATUS.checking;
  return UI_STATUS.researching;
}

module.exports = {
  runResearchJob,
  executeResearch,
  uiStatusForJob,
  canonicalNameFrom,
};
