const mongoose = require('mongoose');

/**
 * New collection for the shared EyeSpySavvy / Final10 Trip ID.
 * Does not alter existing user, reward, or listing schemas.
 */
const savvySharedTripSchema = new mongoose.Schema(
  {
    tripId: { type: String, required: true, unique: true, index: true },
    userId: { type: String, required: true, index: true },
    sourceApp: { type: String, required: true, default: 'savvytrip' },
    title: { type: String, required: true },
    destination: { type: String, required: true },
    departDate: { type: String, required: true },
    returnDate: { type: String, required: true },
    budget: { type: Number, default: null },
    currency: { type: String, default: 'USD' },
    productCategories: [{ type: String }],
    itinerary: { type: mongoose.Schema.Types.Mixed, default: () => ({ days: [] }) },
    stages: { type: mongoose.Schema.Types.Mixed, required: true },
    currentStage: { type: String, required: true },
    handoff: { type: mongoose.Schema.Types.Mixed, default: null },
    savedProducts: { type: [mongoose.Schema.Types.Mixed], default: [] },
    pointsAwarded: { type: Number, default: 0 },
    rewards: { type: mongoose.Schema.Types.Mixed, default: () => ({ awarded: false, pointsAwarded: 0 }) },
  },
  { timestamps: true, collection: 'savvysharedtrips' }
);

savvySharedTripSchema.index({ 'handoff.handoffId': 1 }, { sparse: true });

module.exports = mongoose.models.SavvySharedTrip || mongoose.model('SavvySharedTrip', savvySharedTripSchema);
