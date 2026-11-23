const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    entityId: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketEntity', required: true, index: true },
    region: { type: String, default: null },
    condition: { type: String, default: null },
    estimate: { type: Number, required: true },
    lowerBound: { type: Number, default: null },
    upperBound: { type: Number, default: null },
    currency: { type: String, default: null },
    method: { type: String, required: true },
    dataQuality: { type: String, default: null },
    sampleSize: { type: Number, default: null },
    offerType: { type: String, default: 'asking' },
    observedFrom: { type: String, default: null },
    observedTo: { type: String, default: null },
    profiles: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

schema.index({ entityId: 1, createdAt: -1 });

module.exports = { schema, modelName: 'MarketValueSnapshot' };
