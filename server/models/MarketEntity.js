const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    canonicalKey: { type: String, required: true, unique: true },
    canonicalName: { type: String, required: true },
    aliases: { type: [String], default: [] },
    category: { type: String, required: true, index: true },
    industry: { type: String, default: null },
    brand: { type: String, default: null },
    model: { type: String, default: null },
    attributes: { type: mongoose.Schema.Types.Mixed, default: {} },
    benefits: { type: [String], default: [] },
    region: { type: String, default: 'US' },
    currency: { type: String, default: 'USD' },
    tracked: { type: Boolean, default: false, index: true },
    nextRefreshAt: { type: Date, default: null, index: true },
    lastVerifiedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = { schema, modelName: 'MarketEntity' };
