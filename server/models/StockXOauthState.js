const mongoose = require('mongoose');

const stockXOauthStateSchema = new mongoose.Schema(
  {
    nonce: { type: String, required: true, unique: true, index: true },
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    returnTo: { type: String, default: '/admin/stockx-audit' },
    expiresAt: { type: Date, required: true, index: { expires: 0 } },
    consumedAt: { type: Date, default: null },
  },
  { timestamps: true }
);

module.exports = mongoose.model('StockXOauthState', stockXOauthStateSchema);
