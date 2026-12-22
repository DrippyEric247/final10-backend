const mongoose = require('mongoose');

const economySecurityFlagSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    reason: { type: String, required: true, index: true },
    windowKey: { type: String, default: null },
    severity: { type: String, enum: ['review', 'watch'], default: 'review' },
    earned: { type: Number, default: 0 },
    legitimateMax: { type: Number, default: 0 },
    evidence: { type: [mongoose.Schema.Types.Mixed], default: [] },
    status: { type: String, enum: ['open', 'reviewed'], default: 'open', index: true },
    monitoringOnly: { type: Boolean, default: true },
    fingerprint: { type: String, required: true, unique: true },
  },
  { timestamps: true }
);

economySecurityFlagSchema.index({ createdAt: -1 });

module.exports = mongoose.model('EconomySecurityFlag', economySecurityFlagSchema);
