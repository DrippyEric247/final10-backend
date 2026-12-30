const mongoose = require('mongoose');

const SavvyAiGatewayUsageSchema = new mongoose.Schema(
  {
    month: { type: String, required: true, index: true },
    task: { type: String, required: true, index: true },
    purpose: { type: String, default: 'operating' },
    source: { type: String, required: true },
    model: { type: String, default: null },
    generationId: { type: String, default: null },
    fallbackReason: { type: String, default: null },
    promptTokens: { type: Number, default: 0 },
    completionTokens: { type: Number, default: 0 },
    costUsd: { type: Number, default: 0 },
    latencyMs: { type: Number, default: 0 },
    cacheHit: { type: Boolean, default: false },
    duplicatePrevented: { type: Boolean, default: false },
  },
  { timestamps: true }
);

SavvyAiGatewayUsageSchema.index({ createdAt: -1 });

module.exports = mongoose.models.SavvyAiGatewayUsage
  || mongoose.model('SavvyAiGatewayUsage', SavvyAiGatewayUsageSchema);
