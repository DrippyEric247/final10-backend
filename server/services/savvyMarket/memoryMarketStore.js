const { ACTIVE_JOB_STATUSES, WEEK_MS } = require('./constants');
const { assertCollectorRecordWritable } = require('./collectorIntelligence/collectorRecordGuard');

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function createMemoryMarketStore() {
  const entities = [];
  const offers = [];
  const relationships = [];
  const observations = [];
  const snapshots = [];
  const jobs = [];
  const demand = [];
  const issues = [];
  const collectorRecords = [];
  let seq = 1;
  let tail = Promise.resolve();

  const exclusive = (fn) => {
    const run = tail.then(() => fn());
    tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  };

  const nextId = (prefix) => `${prefix}_${seq++}`;

  return {
    kind: 'memory',
    recordDemand(input) {
      return exclusive(() => {
        const key = `${input.subjectKey}|${input.locale || 'en-US'}`;
        let row = demand.find((item) => item.key === key);
        if (!row) {
          row = {
            key,
            normalizedSubject: input.normalizedSubject,
            category: input.category,
            locale: input.locale || 'en-US',
            aggregateCount: 0,
            researchPriority: 0,
            lastSearchedAt: null,
          };
          demand.push(row);
        }
        row.aggregateCount += 1;
        row.researchPriority = row.aggregateCount;
        row.lastSearchedAt = input.now || new Date().toISOString();
        return clone(row);
      });
    },
    findEntityByKey(canonicalKey) {
      return exclusive(() => clone(entities.find((row) => row.canonicalKey === canonicalKey) || null));
    },
    getEntity(id) {
      return exclusive(() => clone(entities.find((row) => row.id === id) || null));
    },
    upsertEntity(input) {
      return exclusive(() => {
        let row = entities.find((item) => item.canonicalKey === input.canonicalKey);
        const now = new Date().toISOString();
        if (!row) {
          row = {
            id: nextId('ent'),
            canonicalKey: input.canonicalKey,
            canonicalName: input.canonicalName,
            aliases: input.aliases || [],
            category: input.category,
            industry: input.industry,
            brand: input.brand || null,
            model: input.model || null,
            attributes: input.attributes || {},
            benefits: [],
            region: input.region,
            currency: input.currency,
            tracked: false,
            nextRefreshAt: null,
            lastVerifiedAt: null,
            createdAt: now,
            updatedAt: now,
          };
          entities.push(row);
        } else {
          row.updatedAt = now;
          row.attributes = { ...row.attributes, ...(input.attributes || {}) };
          const alias = input.canonicalName;
          if (alias && !row.aliases.includes(alias)) row.aliases.push(alias);
        }
        return clone(row);
      });
    },
    markTracked(entityId, when) {
      return exclusive(() => {
        const row = entities.find((item) => item.id === entityId);
        if (!row) return null;
        const base = when ? new Date(when) : new Date();
        row.tracked = true;
        row.lastVerifiedAt = base.toISOString();
        row.nextRefreshAt = new Date(base.getTime() + WEEK_MS).toISOString();
        row.updatedAt = row.lastVerifiedAt;
        return clone(row);
      });
    },
    setNextRefreshAt(entityId, iso) {
      return exclusive(() => {
        const row = entities.find((item) => item.id === entityId);
        if (!row) return null;
        row.nextRefreshAt = iso;
        row.tracked = true;
        return clone(row);
      });
    },
    listOffers(entityId) {
      return exclusive(() => offers.filter((row) => row.entityId === entityId).map(clone));
    },
    insertOffers(rows) {
      return exclusive(() => {
        const saved = rows.map((row) => {
          const stored = { ...row, id: nextId('off') };
          offers.push(stored);
          return clone(stored);
        });
        return saved;
      });
    },
    insertObservations(rows) {
      return exclusive(() =>
        rows.map((row) => {
          const stored = { ...row, id: nextId('obs') };
          observations.push(stored);
          return clone(stored);
        })
      );
    },
    listObservations(entityId) {
      return exclusive(() => observations.filter((row) => row.entityId === entityId).map(clone));
    },
    insertSnapshot(row) {
      return exclusive(() => {
        const stored = { ...row, id: nextId('snap'), createdAt: row.createdAt || new Date().toISOString() };
        snapshots.push(stored);
        return clone(stored);
      });
    },
    listSnapshots(entityId) {
      return exclusive(() => snapshots.filter((row) => row.entityId === entityId).map(clone));
    },
    upsertRelationship(row) {
      return exclusive(() => {
        let existing = relationships.find(
          (item) =>
            item.entityId === row.entityId &&
            item.relatedEntityId === row.relatedEntityId &&
            item.relationshipType === row.relationshipType
        );
        if (!existing) {
          existing = { ...row, id: nextId('rel'), evidenceIds: [...(row.evidenceIds || [])] };
          relationships.push(existing);
        } else {
          existing.rationale = row.rationale || existing.rationale;
          existing.evidenceIds = Array.from(new Set([...(existing.evidenceIds || []), ...(row.evidenceIds || [])]));
        }
        return clone(existing);
      });
    },
    listRelationships(entityId) {
      return exclusive(() => relationships.filter((row) => row.entityId === entityId).map(clone));
    },
    findActiveJob(subjectKey) {
      return exclusive(() =>
        clone(
          jobs.find((job) => job.subjectKey === subjectKey && ACTIVE_JOB_STATUSES.includes(job.status)) || null
        )
      );
    },
    createJob(input) {
      return exclusive(() => {
        const active = jobs.find(
          (job) => job.subjectKey === input.subjectKey && ACTIVE_JOB_STATUSES.includes(job.status)
        );
        if (active) return { job: clone(active), created: false };
        const now = new Date().toISOString();
        const job = {
          id: nextId('job'),
          subjectKey: input.subjectKey,
          normalizedQuery: input.normalizedQuery,
          entityId: input.entityId || null,
          status: 'queued',
          stages: [],
          error: null,
          warnings: [],
          attempts: 0,
          createdAt: now,
          completedAt: null,
          nextRefreshAt: null,
          trigger: input.trigger || 'search',
        };
        jobs.push(job);
        return { job: clone(job), created: true };
      });
    },
    claimNextQueued() {
      return exclusive(() => {
        const job = jobs.find((item) => item.status === 'queued');
        if (!job) return null;
        job.status = 'running';
        return clone(job);
      });
    },
    getJob(id) {
      return exclusive(() => clone(jobs.find((job) => job.id === id) || null));
    },
    updateJob(id, patch) {
      return exclusive(() => {
        const job = jobs.find((item) => item.id === id);
        if (!job) return null;
        Object.assign(job, patch);
        return clone(job);
      });
    },
    listJobs() {
      return exclusive(() => jobs.map(clone));
    },
    findDueTracked(now, limit) {
      return exclusive(() => {
        const time = new Date(now).getTime();
        return entities
          .filter((row) => row.tracked && row.nextRefreshAt && new Date(row.nextRefreshAt).getTime() <= time)
          .sort((a, b) => {
            const da = demand.find((item) => item.normalizedSubject === a.canonicalName);
            const db = demand.find((item) => item.normalizedSubject === b.canonicalName);
            return (db?.researchPriority || 0) - (da?.researchPriority || 0);
          })
          .slice(0, limit)
          .map(clone);
      });
    },
    listDemand() {
      return exclusive(() =>
        demand.map((row) => ({
          subjectKey: row.key,
          normalizedSubject: row.normalizedSubject,
          category: row.category,
          locale: row.locale,
          aggregateCount: row.aggregateCount,
          lastSearchedAt: row.lastSearchedAt,
          researchPriority: row.researchPriority,
        }))
      );
    },
    saveCollectorRecord(record) {
      return exclusive(() => {
        if (!collectorRecords) return null;
        const writable = assertCollectorRecordWritable(record, 'memory');
        const identityKey = writable.identityKey;
        let row = collectorRecords.find((item) => item.identityKey === identityKey);
        const now = new Date().toISOString();
        if (!row) {
          row = { id: nextId('col'), identityKey, createdAt: now };
          collectorRecords.push(row);
        }
        row.category = writable.category || null;
        row.canonicalName = writable.canonicalName || null;
        row.evidenceOrigin = writable.evidenceOrigin || 'supplied_evidence';
        row.liveMarketDiscovery = false;
        row.confidence = writable.confidence || 'insufficient';
        row.lastVerifiedAt = writable.lastVerifiedAt || null;
        row.record = clone(writable);
        row.updatedAt = now;
        return clone(row);
      });
    },
    getCollectorRecord(identityKey) {
      return exclusive(() => clone(collectorRecords.find((row) => row.identityKey === identityKey) || null));
    },
    listCollectorRecords() {
      return exclusive(() => collectorRecords.map(clone));
    },
    insertIssue(input) {
      return exclusive(() => {
        const row = {
          id: nextId('issue'),
          query: String(input.query || '').slice(0, 200),
          jobId: input.jobId || null,
          note: String(input.note || '').slice(0, 500),
          createdAt: new Date().toISOString(),
        };
        issues.push(row);
        return clone(row);
      });
    },
    counts() {
      return exclusive(() => ({
        entities: entities.length,
        offers: offers.length,
        observations: observations.length,
        snapshots: snapshots.length,
        jobs: jobs.length,
        relationships: relationships.length,
        demand: demand.length,
        collectorRecords: collectorRecords.length,
      }));
    },
  };
}

module.exports = { createMemoryMarketStore };
