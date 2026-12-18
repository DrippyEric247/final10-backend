const express = require('express');
const auth = require('../middleware/auth');
const { TripPlannerError } = require('../services/tripPlanner/tripPlannerDomain');
const { createTripPlannerService } = require('../services/tripPlanner/tripPlannerService');
const { createMongooseTripStore } = require('../services/tripPlanner/mongooseTripStore');

function sendPlannerError(err, res, next) {
  if (err instanceof TripPlannerError || err?.name === 'TripPlannerError') {
    return res.status(err.status || 400).json({
      code: err.code || 'TRIP_PLANNER_ERROR',
      message: err.message,
    });
  }
  return next(err);
}

function createTripPlannerRouters({ service, authMiddleware }) {
  const savvytrip = express.Router();
  const final10 = express.Router();

  savvytrip.get('/catalogs', authMiddleware, (req, res) => {
    res.json(service.catalogs());
  });

  savvytrip.get('/sample', authMiddleware, (req, res) => {
    res.json({ input: service.sampleInput() });
  });

  savvytrip.post('/trips', authMiddleware, async (req, res, next) => {
    try {
      const trip = await service.createTrip(req.user, req.body || {});
      res.status(201).json({ trip });
    } catch (err) {
      sendPlannerError(err, res, next);
    }
  });

  savvytrip.get('/trips/:tripId', authMiddleware, async (req, res, next) => {
    try {
      const trip = await service.getTrip(req.user, req.params.tripId);
      res.json({ trip });
    } catch (err) {
      sendPlannerError(err, res, next);
    }
  });

  savvytrip.patch('/trips/:tripId', authMiddleware, async (req, res, next) => {
    try {
      const trip = await service.updateTrip(req.user, req.params.tripId, req.body || {});
      res.json({ trip });
    } catch (err) {
      sendPlannerError(err, res, next);
    }
  });

  savvytrip.post('/trips/:tripId/stages/:stage/:action', authMiddleware, async (req, res, next) => {
    try {
      const result = await service.actOnStage(
        req.user,
        req.params.tripId,
        req.params.stage,
        req.params.action,
        req.body || {}
      );
      res.json(result);
    } catch (err) {
      sendPlannerError(err, res, next);
    }
  });

  savvytrip.post('/trips/:tripId/handoff', authMiddleware, async (req, res, next) => {
    try {
      const result = await service.createHandoff(req.user, req.params.tripId, req.body || {});
      res.json(result);
    } catch (err) {
      sendPlannerError(err, res, next);
    }
  });

  final10.get('/handoff/:handoffId', authMiddleware, async (req, res, next) => {
    try {
      const context = await service.receiveHandoff(req.user, req.params.handoffId);
      res.json({ context });
    } catch (err) {
      sendPlannerError(err, res, next);
    }
  });

  final10.get('/trips/:tripId', authMiddleware, async (req, res, next) => {
    try {
      const trip = await service.getTrip(req.user, req.params.tripId);
      res.json({ trip });
    } catch (err) {
      sendPlannerError(err, res, next);
    }
  });

  final10.get('/trips/:tripId/discover', authMiddleware, async (req, res, next) => {
    try {
      const discovery = await service.discover(req.user, req.params.tripId);
      res.json(discovery);
    } catch (err) {
      sendPlannerError(err, res, next);
    }
  });

  final10.post('/trips/:tripId/selections', authMiddleware, async (req, res, next) => {
    try {
      const result = await service.saveProduct(req.user, req.params.tripId, req.body || {});
      res.json(result);
    } catch (err) {
      sendPlannerError(err, res, next);
    }
  });

  return { savvytrip, final10 };
}

const productionService = createTripPlannerService(createMongooseTripStore());
const productionRouters = createTripPlannerRouters({
  service: productionService,
  authMiddleware: auth,
});

module.exports = {
  savvytrip: productionRouters.savvytrip,
  final10: productionRouters.final10,
  createTripPlannerRouters,
  createTripPlannerService,
};
