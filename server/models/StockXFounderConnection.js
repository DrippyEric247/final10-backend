const mongoose = require('mongoose');

const stockXFounderConnectionSchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, default: 'founder' },
    connectedByUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    connectedByEmail: { type: String, default: null },
    accessTokenEnc: { type: String, default: null, select: false },
    refreshTokenEnc: { type: String, default: null, select: false },
    idTokenEnc: { type: String, default: null, select: false },
    tokenType: { type: String, default: 'Bearer' },
    scope: { type: String, default: null },
    expiresAt: { type: Date, default: null },
    connectedAt: { type: Date, default: null },
    lastRefreshAt: { type: Date, default: null },
  },
  { timestamps: true }
);

stockXFounderConnectionSchema.methods.toSafeStatus = function toSafeStatus() {
  return {
    connected: Boolean(this.connectedAt && this.expiresAt),
    connectedAt: this.connectedAt || null,
    expiresAt: this.expiresAt || null,
    lastRefreshAt: this.lastRefreshAt || null,
    hasRefreshToken: Boolean(this.refreshTokenEnc),
    scope: this.scope || null,
    connectedByEmail: this.connectedByEmail || null,
  };
};

module.exports = mongoose.model('StockXFounderConnection', stockXFounderConnectionSchema);
