const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    identityKey: { type: String, required: true, unique: true },
    category: { type: String, default: null, index: true },
    canonicalName: { type: String, default: null },
    evidenceOrigin: { type: String, required: true },
    liveMarketDiscovery: { type: Boolean, default: false },
    confidence: { type: String, default: 'insufficient' },
    lastVerifiedAt: { type: Date, default: null },
    record: { type: mongoose.Schema.Types.Mixed, required: true },
  },
  { timestamps: true }
);

module.exports = { schema, modelName: 'MarketCollectorRecord' };
