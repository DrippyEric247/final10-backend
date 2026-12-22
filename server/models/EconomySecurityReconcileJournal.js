const mongoose = require('mongoose');

const economySecurityReconcileJournalSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true },
    status: { type: String, enum: ['applied', 'reversed'], default: 'applied' },
    ledgerActions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    mirrorActions: { type: [mongoose.Schema.Types.Mixed], default: [] },
    canonicalBalancesPreserved: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('EconomySecurityReconcileJournal', economySecurityReconcileJournalSchema);
