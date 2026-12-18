/**
 * MongoDB adapter. Documents use the same field names as the memory store
 * plus a string `id` so the research pipeline does not branch.
 */

const { getRegisteredMarketModels } = require('./marketConnection');
const { ACTIVE_JOB_STATUSES, WEEK_MS } = require('./constants');
const { assertCollectorRecordWritable } = require('./collectorIntelligence/collectorRecordGuard');

function present(doc) {
  if (!doc) return null;
  const row = typeof doc.toObject === 'function' ? doc.toObject() : { ...doc };
  row.id = String(row._id);
  if (row.entityId) row.entityId = String(row.entityId);
  if (row.relatedEntityId) row.relatedEntityId = String(row.relatedEntityId);
  delete row._id;
  delete row.__v;
  return row;
}

function createMongoMarketStore() {
  const models = () => getRegisteredMarketModels();
  return {
    kind: 'mongo',
    async recordDemand(input) {
      const { MarketSearchDemand } = await models();
      const locale = input.locale || 'en-US';
      const row = await MarketSearchDemand.findOneAndUpdate(
        { subjectKey: input.subjectKey, locale },
        {
          $set: {
            normalizedSubject: input.normalizedSubject,
            category: input.category,
            lastSearchedAt: input.now || new Date(),
          },
          $inc: { aggregateCount: 1, researchPriority: 1 },
          $setOnInsert: { subjectKey: input.subjectKey, locale },
        },
        { upsert: true, new: true }
      );
      return present(row);
    },
    async findEntityByKey(canonicalKey) {
      const { MarketEntity } = await models();
      return present(await MarketEntity.findOne({ canonicalKey }).lean());
    },
    async getEntity(id) {
      if (!id) return null;
      const { MarketEntity } = await models();
      return present(await MarketEntity.findById(id).lean());
    },
    async upsertEntity(input) {
      const { MarketEntity } = await models();
      const row = await MarketEntity.findOneAndUpdate(
        { canonicalKey: input.canonicalKey },
        {
          $setOnInsert: {
            canonicalKey: input.canonicalKey,
            canonicalName: input.canonicalName,
            category: input.category,
            industry: input.industry,
            brand: input.brand || null,
            model: input.model || null,
            region: input.region,
            currency: input.currency,
          },
          $set: { attributes: input.attributes || {} },
          $addToSet: { aliases: { $each: [input.canonicalName, ...(input.aliases || [])].filter(Boolean) } },
        },
        { upsert: true, new: true }
      );
      return present(row);
    },
    async markTracked(entityId, when) {
      const { MarketEntity } = await models();
      const base = when ? new Date(when) : new Date();
      const row = await MarketEntity.findByIdAndUpdate(
        entityId,
        {
          tracked: true,
          lastVerifiedAt: base,
          nextRefreshAt: new Date(base.getTime() + WEEK_MS),
        },
        { new: true }
      );
      return present(row);
    },
    async setNextRefreshAt(entityId, iso) {
      const { MarketEntity } = await models();
      return present(
        await MarketEntity.findByIdAndUpdate(
          entityId,
          { tracked: true, nextRefreshAt: new Date(iso) },
          { new: true }
        )
      );
    },
    async listOffers(entityId) {
      const { MarketOffer } = await models();
      const rows = await MarketOffer.find({ entityId }).lean();
      return rows.map(present);
    },
    async insertOffers(rows) {
      if (!rows.length) return [];
      const { MarketOffer } = await models();
      const docs = await MarketOffer.insertMany(rows);
      return docs.map(present);
    },
    async insertObservations(rows) {
      if (!rows.length) return [];
      const { MarketObservation } = await models();
      const docs = await MarketObservation.insertMany(rows);
      return docs.map(present);
    },
    async listObservations(entityId) {
      const { MarketObservation } = await models();
      const rows = await MarketObservation.find({ entityId }).lean();
      return rows.map(present);
    },
    async insertSnapshot(row) {
      const { MarketValueSnapshot } = await models();
      const doc = await MarketValueSnapshot.create(row);
      return present(doc);
    },
    async listSnapshots(entityId) {
      const { MarketValueSnapshot } = await models();
      const rows = await MarketValueSnapshot.find({ entityId }).lean();
      return rows.map(present);
    },
    async upsertRelationship(row) {
      const { MarketRelationship } = await models();
      const doc = await MarketRelationship.findOneAndUpdate(
        {
          entityId: row.entityId,
          relatedEntityId: row.relatedEntityId,
          relationshipType: row.relationshipType,
        },
        {
          $set: { rationale: row.rationale },
          $addToSet: { evidenceIds: { $each: row.evidenceIds || [] } },
        },
        { upsert: true, new: true }
      );
      return present(doc);
    },
    async listRelationships(entityId) {
      const { MarketRelationship } = await models();
      const rows = await MarketRelationship.find({ entityId }).lean();
      return rows.map(present);
    },
    async findActiveJob(subjectKey) {
      const { MarketResearchJob } = await models();
      return present(
        await MarketResearchJob.findOne({ subjectKey, status: { $in: ACTIVE_JOB_STATUSES } }).lean()
      );
    },
    async createJob(input) {
      const { MarketResearchJob } = await models();
      const active = await MarketResearchJob.findOne({
        subjectKey: input.subjectKey,
        status: { $in: ACTIVE_JOB_STATUSES },
      });
      if (active) return { job: present(active), created: false };
      try {
        const doc = await MarketResearchJob.create({
          subjectKey: input.subjectKey,
          normalizedQuery: input.normalizedQuery,
          entityId: input.entityId || null,
          status: 'queued',
          stages: [],
          warnings: [],
          attempts: 0,
          trigger: input.trigger || 'search',
        });
        return { job: present(doc), created: true };
      } catch (err) {
        if (err && err.code === 11000) {
          const again = await MarketResearchJob.findOne({
            subjectKey: input.subjectKey,
            status: { $in: ACTIVE_JOB_STATUSES },
          });
          return { job: present(again), created: false };
        }
        throw err;
      }
    },
    async claimNextQueued() {
      const { MarketResearchJob } = await models();
      const doc = await MarketResearchJob.findOneAndUpdate(
        { status: 'queued' },
        { status: 'running' },
        { sort: { createdAt: 1 }, new: true }
      );
      return present(doc);
    },
    async getJob(id) {
      const { MarketResearchJob } = await models();
      return present(await MarketResearchJob.findById(id).lean());
    },
    async updateJob(id, patch) {
      const { MarketResearchJob } = await models();
      return present(await MarketResearchJob.findByIdAndUpdate(id, patch, { new: true }));
    },
    async listJobs() {
      const { MarketResearchJob } = await models();
      const rows = await MarketResearchJob.find({}).lean();
      return rows.map(present);
    },
    async findDueTracked(now, limit) {
      const { MarketEntity } = await models();
      const rows = await MarketEntity.find({
        tracked: true,
        nextRefreshAt: { $lte: now },
      })
        .sort({ nextRefreshAt: 1 })
        .limit(limit)
        .lean();
      return rows.map(present);
    },
    async listDemand() {
      const { MarketSearchDemand } = await models();
      const rows = await MarketSearchDemand.find({}).sort({ researchPriority: -1 }).limit(50).lean();
      return rows.map((row) => ({
        subjectKey: row.subjectKey,
        normalizedSubject: row.normalizedSubject,
        category: row.category,
        locale: row.locale,
        aggregateCount: row.aggregateCount,
        lastSearchedAt: row.lastSearchedAt,
        researchPriority: row.researchPriority,
      }));
    },
    async saveCollectorRecord(record) {
      const { MarketCollectorRecord } = await models();
      const writable = assertCollectorRecordWritable(record, 'mongo');
      const doc = await MarketCollectorRecord.findOneAndUpdate(
        { identityKey: writable.identityKey },
        {
          $set: {
            category: writable.category || null,
            canonicalName: writable.canonicalName || null,
            evidenceOrigin: writable.evidenceOrigin || 'supplied_evidence',
            liveMarketDiscovery: false,
            confidence: writable.confidence || 'insufficient',
            lastVerifiedAt: writable.lastVerifiedAt || null,
            record: writable,
          },
        },
        { upsert: true, new: true }
      );
      return present(doc);
    },
    async getCollectorRecord(identityKey) {
      const { MarketCollectorRecord } = await models();
      return present(await MarketCollectorRecord.findOne({ identityKey }).lean());
    },
    async listCollectorRecords() {
      const { MarketCollectorRecord } = await models();
      const rows = await MarketCollectorRecord.find({}).lean();
      return rows.map(present);
    },
    async insertIssue(input) {
      const { MarketResearchIssue } = await models();
      const doc = await MarketResearchIssue.create({
        query: String(input.query || '').slice(0, 200),
        jobId: input.jobId || null,
        note: String(input.note || '').slice(0, 500),
      });
      return present(doc);
    },
    async counts() {
      const {
        MarketEntity,
        MarketOffer,
        MarketObservation,
        MarketValueSnapshot,
        MarketResearchJob,
        MarketRelationship,
        MarketSearchDemand,
        MarketCollectorRecord,
      } = await models();
      const [entities, offers, observations, snapshots, jobs, relationships, demand, collectorRecords] = await Promise.all([
        MarketEntity.countDocuments(),
        MarketOffer.countDocuments(),
        MarketObservation.countDocuments(),
        MarketValueSnapshot.countDocuments(),
        MarketResearchJob.countDocuments(),
        MarketRelationship.countDocuments(),
        MarketSearchDemand.countDocuments(),
        MarketCollectorRecord.countDocuments(),
      ]);
      return { entities, offers, observations, snapshots, jobs, relationships, demand, collectorRecords };
    },
  };
}

module.exports = { createMongoMarketStore };
