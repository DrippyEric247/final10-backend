const SavvySharedTrip = require('../../models/SavvySharedTrip');
const { clone } = require('./tripPlannerDomain');

function toRecord(doc) {
  if (!doc) return null;
  const raw = typeof doc.toObject === 'function' ? doc.toObject() : doc;
  return {
    tripId: raw.tripId,
    userId: String(raw.userId),
    sourceApp: raw.sourceApp,
    title: raw.title,
    destination: raw.destination,
    departDate: raw.departDate,
    returnDate: raw.returnDate,
    budget: raw.budget ?? null,
    currency: raw.currency || 'USD',
    productCategories: raw.productCategories || [],
    itinerary: raw.itinerary || { days: [] },
    stages: raw.stages,
    currentStage: raw.currentStage,
    handoff: raw.handoff || null,
    savedProducts: raw.savedProducts || [],
    pointsAwarded: 0,
    rewards: raw.rewards,
    createdAt: raw.createdAt ? new Date(raw.createdAt).toISOString() : raw.updatedAt,
    updatedAt: raw.updatedAt ? new Date(raw.updatedAt).toISOString() : new Date().toISOString(),
  };
}

function createMongooseTripStore() {
  return {
    async insert(trip) {
      await SavvySharedTrip.create(clone(trip));
    },
    async update(trip) {
      const next = clone(trip);
      const updated = await SavvySharedTrip.findOneAndUpdate({ tripId: trip.tripId }, next, {
        new: true,
        runValidators: true,
      });
      if (!updated) {
        const err = new Error('Trip not found');
        err.code = 'TRIP_NOT_FOUND';
        throw err;
      }
    },
    async findByTripId(tripId) {
      const doc = await SavvySharedTrip.findOne({ tripId: String(tripId || '') });
      return toRecord(doc);
    },
    async findByHandoffId(handoffId) {
      const doc = await SavvySharedTrip.findOne({ 'handoff.handoffId': String(handoffId || '') });
      return toRecord(doc);
    },
  };
}

module.exports = { createMongooseTripStore };
