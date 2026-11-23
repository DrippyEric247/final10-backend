const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    entityId: { type: mongoose.Schema.Types.ObjectId, ref: 'MarketEntity', required: true, index: true },
    seller: { type: String, default: null },
    price: { type: Number, required: true },
    currency: { type: String, required: true },
    condition: { type: String, default: null },
    fees: { type: mongoose.Schema.Types.Mixed, default: null },
    availability: { type: String, default: null },
    sourceUrl: { type: String, required: true },
    providerId: { type: String, required: true },
    offerType: { type: String, required: true },
    evidenceType: { type: String, required: true },
    verificationStatus: { type: String, required: true },
    retentionStatus: { type: String, required: true },
    observedAt: { type: Date, required: true },
    lastVerifiedAt: { type: Date, default: null },
    listingStatus: { type: String, default: null },
    provenance: { type: mongoose.Schema.Types.Mixed, default: null },
  },
  { timestamps: true }
);

schema.index({ entityId: 1, sourceUrl: 1, observedAt: -1 });

module.exports = { schema, modelName: 'MarketOffer' };
