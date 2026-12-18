const mongoose = require('mongoose');

const schema = new mongoose.Schema(
  {
    query: { type: String, required: true },
    jobId: { type: String, default: null },
    note: { type: String, default: '' },
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

module.exports = { schema, modelName: 'MarketResearchIssue' };
