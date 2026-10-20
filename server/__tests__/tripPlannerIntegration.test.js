const http = require('http');
const express = require('express');
const fs = require('fs');
const path = require('path');
const { createMemoryTripStore } = require('../services/tripPlanner/memoryTripStore');
const { createTripPlannerService } = require('../services/tripPlanner/tripPlannerService');
const { createTripPlannerRouters } = require('../routes/tripPlannerRoutes');
const { runSampleTripScenario, OWNER, OTHER } = require('../services/tripPlanner/sampleTripScenario');
const { TripPlannerError } = require('../services/tripPlanner/tripPlannerDomain');

function testAuth(req, res, next) {
  const userId = req.header('x-user-id');
  if (!userId) {
    return res.status(401).json({ code: 'NO_TOKEN', message: 'Authentication required' });
  }
  req.user = { _id: userId };
  return next();
}

function createTestApp(service) {
  const app = express();
  app.use(express.json());
  const routers = createTripPlannerRouters({ service, authMiddleware: testAuth });
  app.use('/api/savvytrip/planner', routers.savvytrip);
  app.use('/api/final10/trip-essentials', routers.final10);
  return app;
}

function listen(app) {
  return new Promise((resolve) => {
    const server = http.createServer(app);
    server.listen(0, '127.0.0.1', () => resolve(server));
  });
}

async function api(server, method, urlPath, { userId, body } = {}) {
  const { port } = server.address();
  const res = await fetch(`http://127.0.0.1:${port}${urlPath}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(userId ? { 'x-user-id': userId } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('EyeSpySavvy × Final10 trip planner', () => {
  test('sample trip keeps one Trip ID from EyeSpySavvy through Final10 and back', async () => {
    const result = await runSampleTripScenario();
    expect(result.failed).toEqual([]);
    expect(result.pass).toBe(true);
    expect(result.sample.tripId).toMatch(/^trip_/);
    expect(result.sample.pointsAwarded).toBe(0);
  });

  test('planner modules do not call Savvy Core earn paths', () => {
    const dir = path.join(__dirname, '../services/tripPlanner');
    const files = ['tripPlannerDomain.js', 'tripPlannerService.js', 'sampleTripScenario.js'];
    const combined = files.map((name) => fs.readFileSync(path.join(dir, name), 'utf8')).join('\n');
    expect(combined).not.toMatch(/earnSavvy|awardAccountXP|awardSavvyFromSavvyTrip|progressAppContracts/);
  });

  test('HTTP handoff, duplicate save, forbidden user, and reward claim', async () => {
    const service = createTripPlannerService(createMemoryTripStore(), {
      getOrigins: () => ({
        eyespyOrigin: 'https://eyespysavvy.app',
        final10Origin: 'https://final10.app',
      }),
    });
    const server = await listen(createTestApp(service));
    try {
      const unauthenticated = await api(server, 'POST', '/api/savvytrip/planner/trips', {
        body: service.sampleInput(),
      });
      expect(unauthenticated.status).toBe(401);

      const created = await api(server, 'POST', '/api/savvytrip/planner/trips', {
        userId: OWNER._id,
        body: service.sampleInput(),
      });
      expect(created.status).toBe(201);
      const tripId = created.data.trip.tripId;

      const other = await api(server, 'GET', `/api/savvytrip/planner/trips/${tripId}`, {
        userId: OTHER._id,
      });
      expect(other.status).toBe(403);
      expect(other.data.code).toBe('TRIP_FORBIDDEN');

      const handoff = await api(server, 'POST', `/api/savvytrip/planner/trips/${tripId}/handoff`, {
        userId: OWNER._id,
        body: {},
      });
      expect(handoff.status).toBe(200);
      const handoffId = handoff.data.handoff.handoffId;
      expect(handoff.data.handoff.final10Url).toBe(`https://final10.app/trip-essentials?handoff=${handoffId}`);

      const again = await api(server, 'POST', `/api/savvytrip/planner/trips/${tripId}/handoff`, {
        userId: OWNER._id,
        body: {},
      });
      expect(again.data.duplicate).toBe(true);
      expect(again.data.handoff.handoffId).toBe(handoffId);

      const forgedReturn = await api(server, 'POST', `/api/savvytrip/planner/trips/${tripId}/handoff`, {
        userId: OWNER._id,
        body: { returnUrl: 'https://evil.example/steal' },
      });
      expect(forgedReturn.status).toBe(400);
      expect(forgedReturn.data.code).toBe('CLIENT_URL_REJECTED');

      const intruderHandoff = await api(server, 'GET', `/api/final10/trip-essentials/handoff/${handoffId}`, {
        userId: OTHER._id,
      });
      expect(intruderHandoff.status).toBe(403);

      const received = await api(server, 'GET', `/api/final10/trip-essentials/handoff/${handoffId}`, {
        userId: OWNER._id,
      });
      expect(received.status).toBe(200);
      expect(received.data.context.tripId).toBe(tripId);
      expect(received.data.context.validated).toBe(true);
      expect(received.data.context.returnUrl).toBe(`https://eyespysavvy.app/planner?tripId=${tripId}`);

      const firstSave = await api(server, 'POST', `/api/final10/trip-essentials/trips/${tripId}/selections`, {
        userId: OWNER._id,
        body: { productId: 'cat_adapter' },
      });
      const secondSave = await api(server, 'POST', `/api/final10/trip-essentials/trips/${tripId}/selections`, {
        userId: OWNER._id,
        body: { productId: 'cat_adapter' },
      });
      expect(firstSave.data.duplicate).toBe(false);
      expect(secondSave.data.duplicate).toBe(true);
      expect(secondSave.data.trip.savedProducts).toHaveLength(1);
      expect(secondSave.data.pointsAwarded).toBe(0);

      const clickClaim = await api(server, 'POST', `/api/final10/trip-essentials/trips/${tripId}/selections`, {
        userId: OWNER._id,
        body: { productId: 'cat_neck_pillow', savvyPoints: 25 },
      });
      expect(clickClaim.status).toBe(400);
      expect(clickClaim.data.code).toBe('CLIENT_REWARD_CLAIM_REJECTED');

      const restored = await api(server, 'GET', `/api/savvytrip/planner/trips/${tripId}`, {
        userId: OWNER._id,
      });
      expect(restored.data.trip.tripId).toBe(tripId);
      expect(restored.data.trip.itinerary.days).toHaveLength(3);
      expect(restored.data.trip.savedProducts.map((item) => item.id)).toEqual(['cat_adapter']);
      expect(restored.data.trip.pointsAwarded).toBe(0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('skipped transportation is not required again and mock stay is labeled', async () => {
    const service = createTripPlannerService(createMemoryTripStore());
    const trip = await service.createTrip(OWNER, service.sampleInput());
    const skipped = await service.actOnStage(OWNER, trip.tripId, 'stay', 'skip', {});
    expect(skipped.trip.stages.stay.status).toBe('skipped');
    expect(skipped.trip.stages.stay.revisitRequired).toBe(false);
    expect(skipped.trip.currentStage).toBe('transportation');

    const movedOn = await service.actOnStage(OWNER, trip.tripId, 'transportation', 'continue', {
      selection: { id: 'mock_transport_metra' },
    });
    expect(movedOn.trip.currentStage).toBe('food');
    expect(movedOn.trip.stages.stay.status).toBe('skipped');
    expect(movedOn.trip.stages.transportation.selection.dataSource).toBe('mock');
    expect(movedOn.trip.stages.transportation.selection.priceLabel).toMatch(/not an actual price/i);

    const back = await service.getTrip(OWNER, trip.tripId);
    expect(back.currentStage).toBe('food');
    expect(back.skippedStages).toEqual(['stay']);
  });

  test('HTTP stages, saved-trip recovery, and return navigation keep one Trip ID', async () => {
    const service = createTripPlannerService(createMemoryTripStore(), {
      getOrigins: () => ({
        eyespyOrigin: 'http://localhost:5173',
        final10Origin: 'http://localhost:3000',
      }),
    });
    const server = await listen(createTestApp(service));
    try {
      const catalogDenied = await api(server, 'GET', '/api/savvytrip/planner/catalogs');
      const essentialsDenied = await api(server, 'GET', '/api/final10/trip-essentials/handoff/hof_missing');
      expect(catalogDenied.status).toBe(401);
      expect(essentialsDenied.status).toBe(401);

      const created = await api(server, 'POST', '/api/savvytrip/planner/trips', {
        userId: OWNER._id,
        body: service.sampleInput(),
      });
      const tripId = created.data.trip.tripId;

      const completed = await api(server, 'POST', `/api/savvytrip/planner/trips/${tripId}/stages/stay/complete`, {
        userId: OWNER._id,
        body: { selection: { id: 'mock_stay_river_north' } },
      });
      expect(completed.status).toBe(200);
      expect(completed.data.trip.stages.stay.status).toBe('completed');
      expect(completed.data.trip.stages.stay.selection.dataSource).toBe('mock');
      expect(completed.data.trip.currentStage).toBe('transportation');
      expect(completed.data.pointsAwarded).toBe(0);

      const skipped = await api(server, 'POST', `/api/savvytrip/planner/trips/${tripId}/stages/transportation/skip`, {
        userId: OWNER._id,
        body: {},
      });
      expect(skipped.data.trip.stages.transportation.status).toBe('skipped');
      expect(skipped.data.trip.stages.transportation.revisitRequired).toBe(false);
      expect(skipped.data.trip.currentStage).toBe('food');

      const continued = await api(server, 'POST', `/api/savvytrip/planner/trips/${tripId}/stages/food/continue`, {
        userId: OWNER._id,
        body: {},
      });
      expect(continued.data.trip.stages.food.status).toBe('in_progress');
      expect(continued.data.trip.currentStage).toBe('final10');
      expect(continued.data.trip.stages.transportation.status).toBe('skipped');

      const days = [
        ...created.data.trip.itinerary.days,
        { id: 'd4', label: 'Day 4 · Buffer', location: 'ORD', notes: 'Keep the same trip' },
      ];
      const patched = await api(server, 'PATCH', `/api/savvytrip/planner/trips/${tripId}`, {
        userId: OWNER._id,
        body: { itinerary: { days } },
      });
      expect(patched.status).toBe(200);

      const handoff = await api(server, 'POST', `/api/savvytrip/planner/trips/${tripId}/handoff`, {
        userId: OWNER._id,
        body: {},
      });
      const handoffId = handoff.data.handoff.handoffId;
      const received = await api(server, 'GET', `/api/final10/trip-essentials/handoff/${handoffId}`, {
        userId: OWNER._id,
      });
      expect(received.data.context).toMatchObject({
        tripId,
        destination: 'Chicago',
        departDate: '2026-11-06',
        returnDate: '2026-11-09',
        budget: 800,
        sourceApp: 'savvytrip',
        targetApp: 'final10',
        validated: true,
      });
      expect(received.data.context.returnUrl).toBe(`http://localhost:5173/planner?tripId=${tripId}`);

      const saved = await api(server, 'POST', `/api/final10/trip-essentials/trips/${tripId}/selections`, {
        userId: OWNER._id,
        body: { productId: 'cat_carry_on' },
      });
      expect(saved.data.trip.savedProducts.map((item) => item.id)).toEqual(['cat_carry_on']);

      const recovered = await api(server, 'GET', `/api/savvytrip/planner/trips/${tripId}`, {
        userId: OWNER._id,
      });
      expect(recovered.data.trip.tripId).toBe(tripId);
      expect(recovered.data.trip.itinerary.days.map((day) => day.id)).toEqual(['d1', 'd2', 'd3', 'd4']);
      expect(recovered.data.trip.stages.stay.selection.id).toBe('mock_stay_river_north');
      expect(recovered.data.trip.stages.transportation.status).toBe('skipped');
      expect(recovered.data.trip.savedProducts).toHaveLength(1);
      expect(recovered.data.trip.returnUrl).toBe(received.data.context.returnUrl);
      expect(recovered.data.trip.pointsAwarded).toBe(0);
    } finally {
      await new Promise((resolve) => server.close(resolve));
    }
  });

  test('unknown mock option and bad link are rejected', async () => {
    const service = createTripPlannerService(createMemoryTripStore());
    const trip = await service.createTrip(OWNER, service.sampleInput());
    await expect(
      service.actOnStage(OWNER, trip.tripId, 'stay', 'complete', { selection: { id: 'live_hotel_1' } })
    ).rejects.toMatchObject({ code: 'UNKNOWN_MOCK_OPTION', status: 400 });

    await service.createHandoff(OWNER, trip.tripId, {});
    await expect(
      service.saveProduct(OWNER, trip.tripId, { url: 'http://insecure.example/item', label: 'Bag', category: 'luggage' })
    ).rejects.toBeInstanceOf(TripPlannerError);
  });
});
