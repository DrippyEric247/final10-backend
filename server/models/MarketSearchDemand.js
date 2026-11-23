const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    subjectKey: { type: String, required: true },
    normalizedSubject: { type: String, required: true },
    category: { type: String, default: null },
    locale: { type: String, required: true },
    aggregateCount: { type: Number, default: 0 },
    lastSearchedAt: { type: Date, default: null },
    researchPriority: { type: Number, default: 0 },
  },
  { timestamps: true }
);

schema.index({ subjectKey: 1, locale: 1 }, { unique: true });
schema.index({ researchPriority: -1, lastSearchedAt: -1 });

module.exports = { schema, modelName: 'MarketSearchDemand' };
