const mongoose = require('mongoose');

const economySecurityMonitorStateSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'default' },
    lastRunAt: { type: Date, default: null },
    lastTrigger: { type: String, default: null },
    lastResult: { type: mongoose.Schema.Types.Mixed, default: {} },
    monitoringOnly: { type: Boolean, default: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('EconomySecurityMonitorState', economySecurityMonitorStateSchema);
