const mongoose = require('mongoose');

const alertMatchSchema = new mongoose.Schema(
  {
    auction: { type: mongoose.Schema.Types.ObjectId, ref: 'Auction', required: true },
    matchedAt: { type: Date, default: Date.now },
    reason: { type: String, default: '' },
    inAppSentAt: { type: Date, default: null },
    emailSentAt: { type: Date, default: null },
    emailDeliveryStatus: {
      type: String,
      enum: ['pending', 'sent', 'retry', 'failed', null],
      default: null,
    },
    emailRetryCount: { type: Number, default: 0 },
    emailNextAttemptAt: { type: Date, default: null },
    emailLastAttemptAt: { type: Date, default: null },
    emailFailureReason: { type: String, default: null },
    savvyGrantedAt: { type: Date, default: null },
    deliveryKey: { type: String, default: null },
  },
  { _id: true }
);

const alertSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true },                 // e.g. "iPhone 14 under $500"
    keywords: [{ type: String, trim: true }],               // ["iphone","14","pro"]
    minPrice: { type: Number },                             // optional floor
    maxPrice: { type: Number },                             // optional cap
    minConfidence: { type: Number, default: 70, min: 0, max: 100 },
    sources: [{ type: String, enum: ['ebay','mercari','facebook','craigslist','other'], default: 'ebay' }],
    persona: { type: String, enum: ["buyer", "seller"], default: "buyer", index: true },
    kind: { type: String, default: "custom", index: true },
    status: { type: String, enum: ["active", "triggered", "paused"], default: "active", index: true },
    context: { type: mongoose.Schema.Types.Mixed, default: {} },
    isActive: { type: Boolean, default: true },
    /** Server time when alert becomes eligible for first scan (Wave 5). */
    eligibleAt: { type: Date, default: null },
    /** Server time when alert is next due for scanning (Wave 5). */
    nextScanAt: { type: Date, default: null },
    lastScannedAt: { type: Date, default: null },
    effectiveSpeedTier: { type: String, default: 'standard' },
    speedLabel: { type: String, default: 'Standard' },
    /** Short-lived scan claim to reduce duplicate worker processing. */
    scanClaimedAt: { type: Date, default: null },
    scanClaimExpiresAt: { type: Date, default: null },
    /** Opaque token — only the claim holder may finalize scan for this alert. */
    scanClaimToken: { type: String, default: null },
    lastTriggeredAt: { type: Date },
    matches: [alertMatchSchema],
    triggerCount: { type: Number, default: 0 },
  },
  { timestamps: true }
);

/**
 * @param {import('mongoose').Document & Record<string, unknown>} auction Saved Auction doc
 */
alertSchema.methods.matchesAuction = function matchesAuction(auction) {
  if (!this.isActive || !auction) return false;

  const platform = String(auction.source?.platform || '').toLowerCase();
  const sources = Array.isArray(this.sources) && this.sources.length
    ? this.sources.map((s) => String(s).toLowerCase())
    : ['ebay'];
  if (!sources.includes(platform)) return false;

  const title = String(auction.title || '').toLowerCase();
  const kws = (this.keywords || []).map((k) => String(k).trim().toLowerCase()).filter(Boolean);
  if (kws.length === 0) return false;
  if (!kws.every((k) => title.includes(k))) return false;

  const bid = Number(auction.currentBid);
  if (
    this.minPrice != null &&
    Number.isFinite(Number(this.minPrice)) &&
    Number.isFinite(bid) &&
    bid < Number(this.minPrice)
  ) {
    return false;
  }
  if (
    this.maxPrice != null &&
    Number.isFinite(Number(this.maxPrice)) &&
    Number.isFinite(bid) &&
    bid > Number(this.maxPrice)
  ) {
    return false;
  }

  const deal = Number(auction.aiScore?.dealPotential);
  const minC = Number(this.minConfidence);
  if (Number.isFinite(minC) && Number.isFinite(deal) && deal < minC) return false;

  return true;
};

/**
 * @returns {string|null} null if auction matches; otherwise rejection reason for diagnostics
 */
alertSchema.methods.explainAuctionMismatch = function explainAuctionMismatch(auction) {
  if (!this.isActive || !auction) return 'inactive_or_no_auction';

  const platform = String(auction.source?.platform || '').toLowerCase();
  const sources = Array.isArray(this.sources) && this.sources.length
    ? this.sources.map((s) => String(s).toLowerCase())
    : ['ebay'];
  if (!sources.includes(platform)) return 'platform_mismatch';

  const title = String(auction.title || '').toLowerCase();
  const kws = (this.keywords || []).map((k) => String(k).trim().toLowerCase()).filter(Boolean);
  if (kws.length === 0) return 'no_keywords';
  const missing = kws.filter((k) => !title.includes(k));
  if (missing.length) return `keyword_miss:${missing.join(',')}`;

  const bid = Number(auction.currentBid);
  if (
    this.minPrice != null &&
    Number.isFinite(Number(this.minPrice)) &&
    Number.isFinite(bid) &&
    bid < Number(this.minPrice)
  ) {
    return 'below_min_price';
  }
  if (
    this.maxPrice != null &&
    Number.isFinite(Number(this.maxPrice)) &&
    Number.isFinite(bid) &&
    bid > Number(this.maxPrice)
  ) {
    return 'above_max_price';
  }

  const deal = Number(auction.aiScore?.dealPotential);
  const minC = Number(this.minConfidence);
  if (Number.isFinite(minC) && Number.isFinite(deal) && deal < minC) {
    return `below_min_confidence:${deal}<${minC}`;
  }

  return null;
};

alertSchema.index({ isActive: 1, nextScanAt: 1, eligibleAt: 1 });
alertSchema.index({ user: 1, isActive: 1 });

module.exports = mongoose.model('Alert', alertSchema);










































