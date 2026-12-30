const mongoose = require('mongoose');

const SavvyAiGatewayBudgetSchema = new mongoose.Schema(
  {
    month: { type: String, required: true, unique: true },
    spentUsd: { type: Number, default: 0 },
    reservedUsd: { type: Number, default: 0 },
    testingSpentUsd: { type: Number, default: 0 },
    requests: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.models.SavvyAiGatewayBudget
  || mongoose.model('SavvyAiGatewayBudget', SavvyAiGatewayBudgetSchema);
