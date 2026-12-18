const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    entityId: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketEntity', required: true, index: true },
    metric: { type: String, required: true },
    value: { type: Number, required: true },
    unit: { type: String, required: true },
    region: { type: String, default: null },
    condition: { type: String, default: null },
    sampleSize: { type: Number, default: 1 },
    sourceIds: { type: [String], default: [] },
    sourceUrl: { type: String, default: null },
    providerId: { type: String, default: null },
    observedAt: { type: Date, required: true },
    evidenceType: { type: String, required: true },
    verificationStatus: { type: String, required: true },
    retentionStatus: { type: String, required: true },
    offerType: { type: String, required: true },
    currency: { type: String, default: null },
    listingStatus: { type: String, default: null },
    provenance: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

schema.index({ entityId: 1, observedAt: -1 });

module.exports = { schema, modelName: 'MarketObservation' };
