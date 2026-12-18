const { clone } = require('./tripPlannerDomain');

function createMemoryTripStore() {
  const byTripId = new Map();
  const byHandoffId = new Map();

  return {
    async insert(trip) {
      if (byTripId.has(trip.tripId)) {
        const err = new Error('Trip already exists');
        err.code = 'TRIP_EXISTS';
        throw err;
      }
      byTripId.set(trip.tripId, clone(trip));
      if (trip.handoff?.handoffId) byHandoffId.set(trip.handoff.handoffId, trip.tripId);
    },
    async update(trip) {
      const previous = byTripId.get(trip.tripId);
      if (previous?.handoff?.handoffId && previous.handoff.handoffId !== trip.handoff?.handoffId) {
        byHandoffId.delete(previous.handoff.handoffId);
      }
      byTripId.set(trip.tripId, clone(trip));
      if (trip.handoff?.handoffId) byHandoffId.set(trip.handoff.handoffId, trip.tripId);
    },
    async findByTripId(tripId) {
      const trip = byTripId.get(String(tripId || ''));
      return trip ? clone(trip) : null;
    },
    async findByHandoffId(handoffId) {
      const tripId = byHandoffId.get(String(handoffId || ''));
      if (!tripId) return null;
      const trip = byTripId.get(tripId);
      return trip ? clone(trip) : null;
    },
  };
}

module.exports = { createMemoryTripStore };
