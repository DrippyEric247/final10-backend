const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    entityId: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketEntity', required: true, index: true },
    relatedEntityId: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketEntity', required: true },
    relationshipType: { type: String, required: true },
    rationale: { type: String, default: '' },
    evidenceIds: { type: [String], default: [] },
  },
  { timestamps: true }
);

schema.index({ entityId: 1, relatedEntityId: 1, relationshipType: 1 }, { unique: true });

module.exports = { schema, modelName: 'MarketRelationship' };
