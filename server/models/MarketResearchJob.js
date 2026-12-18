const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    subjectKey: { type: String, required: true, index: true },
    normalizedQuery: { type: mongoose.Schema.Types.Mixed, required: true },
    entityId: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketEntity', default: null },
    status: { type: String, required: true, index: true },
    stages: { type: [mongoose.Schema.Types.Mixed], default: [] },
    error: { type: String, default: null },
    warnings: { type: [String], default: [] },
    attempts: { type: Number, default: 0 },
    completedAt: { type: Date, default: null },
    nextRefreshAt: { type: Date, default: null },
    trigger: { type: String, default: 'search' },
  },
  { timestamps: true }
);

schema.index(
  { subjectKey: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['queued', 'running'] } },
    name: 'market_job_one_active_subject',
  }
);

module.exports = { schema, modelName: 'MarketResearchJob' };
