/**
 * One sample trip walked from EyeSpySavvy through Final10 and back.
 * Uses the in-memory store so it does not touch Mongo, wallets, or live suppliers.
 */
const { createMemoryTripStore } = require('./memoryTripStore');
const { createTripPlannerService } = require('./tripPlannerService');

const OWNER = { _id: 'user_sample_owner' };
const OTHER = { _id: 'user_other' };

async function runSampleTripScenario(options = {}) {
  const service = options.service || createTripPlannerService(createMemoryTripStore(), {
    getOrigins: () => ({
      eyespyOrigin: 'http://localhost:5173',
      final10Origin: 'http://localhost:3000',
    }),
  });

  const input = service.sampleInput();
  const created = await service.createTrip(OWNER, input);
  const tripId = created.tripId;
  const itineraryBefore = JSON.stringify(created.itinerary);

  const stay = await service.actOnStage(OWNER, tripId, 'stay', 'complete', {
    selection: { id: 'mock_stay_river_north' },
  });
  const skipped = await service.actOnStage(OWNER, tripId, 'transportation', 'skip', {});
  const continued = await service.actOnStage(OWNER, tripId, 'food', 'continue', {});
  const handoff = await service.createHandoff(OWNER, tripId, {});
  const handoffAgain = await service.createHandoff(OWNER, tripId, {});

  const context = await service.receiveHandoff(OWNER, handoff.handoff.handoffId);
  const discovery = await service.discover(OWNER, tripId);
  const saved = await service.saveProduct(OWNER, tripId, { productId: 'cat_carry_on' });
  const savedAgain = await service.saveProduct(OWNER, tripId, { productId: 'cat_carry_on' });
  const restored = await service.getTrip(OWNER, tripId);

  let forbiddenStatus = null;
  try {
    await service.getTrip(OTHER, tripId);
  } catch (err) {
    forbiddenStatus = err.status;
  }

  let rewardStatus = null;
  try {
    await service.actOnStage(OWNER, tripId, 'review', 'complete', { points: 500 });
  } catch (err) {
    rewardStatus = err.status;
  }

  const checks = {
    tripIdContinuity: created.tripId === context.tripId && context.tripId === restored.tripId,
    sameDestination: context.destination === 'Chicago' && restored.destination === 'Chicago',
    sameDates: context.departDate === '2026-11-06' && context.returnDate === '2026-11-09',
    sameBudget: context.budget === 800,
    categoriesPassed: context.productCategories.join(',') === 'luggage,adapters,travel-comfort',
    handoffValidated: context.validated === true && context.sourceApp === 'savvytrip' && context.targetApp === 'final10',
    duplicateHandoff: handoffAgain.duplicate === true && handoffAgain.handoff.handoffId === handoff.handoff.handoffId,
    duplicateSave: savedAgain.duplicate === true && restored.savedProducts.length === 1,
    stayMock: stay.trip.stages.stay.selection.dataSource === 'mock' && stay.trip.stages.stay.selection.reservationStatus === 'not_a_reservation',
    transportationSkipped: skipped.trip.stages.transportation.status === 'skipped' && skipped.trip.stages.transportation.revisitRequired === false,
    skippedNotCurrent: continued.trip.currentStage !== 'transportation' && restored.currentStage !== 'transportation',
    itineraryPreserved: JSON.stringify(restored.itinerary) === itineraryBefore,
    selectionPreserved: restored.savedProducts[0]?.id === 'cat_carry_on' && restored.stages.stay.selection.id === 'mock_stay_river_north',
    returnUrlKeepsTrip: restored.returnUrl.includes(`tripId=${tripId}`) && restored.returnUrl.includes('/planner'),
    authorization: forbiddenStatus === 403,
    rewardRejected: rewardStatus === 400 && restored.pointsAwarded === 0 && restored.rewards.awarded === false,
    discoveryNotLive: discovery.liveMarketplace === false && discovery.items.every((item) => item.livePrice === false),
    noPointsOnSave: saved.pointsAwarded === 0,
  };

  const failed = Object.entries(checks).filter(([, ok]) => !ok).map(([name]) => name);
  return {
    pass: failed.length === 0,
    failed,
    sample: {
      title: input.title,
      tripId,
      handoffId: handoff.handoff.handoffId,
      final10Url: handoff.handoff.final10Url,
      returnUrl: restored.returnUrl,
      destination: restored.destination,
      savedProductId: restored.savedProducts[0]?.id || null,
      skippedStages: restored.skippedStages,
      pointsAwarded: restored.pointsAwarded,
    },
    checks,
  };
}

module.exports = { runSampleTripScenario, OWNER, OTHER };
