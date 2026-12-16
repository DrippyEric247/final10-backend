jest.mock('../models/Alert', () => ({ find: jest.fn() }));
jest.mock('../models/User', () => ({}));
jest.mock('../middleware/auth', () => jest.fn());
jest.mock('../middleware/rateLimits', () => ({ alertMutationLimiter: jest.fn() }));
jest.mock('../services/betaTesterService', () => ({}));
jest.mock('../services/auditLogger', () => ({}));
jest.mock('../services/premiumEntitlementService', () => ({}));
jest.mock('../services/alertTimingService', () => ({}));
jest.mock('../services/alertCreationService', () => ({
  serializeAlertForClient: (alert) => ({ matches: alert.matches }),
  refreshAlertScheduleIfNeeded: jest.fn(),
}));

const Alert = require('../models/Alert');
const auth = require('../middleware/auth');
const { refreshAlertScheduleIfNeeded } = require('../services/alertCreationService');
const router = require('../routes/alerts');

test('authenticated alert reads keep the listing after a schedule refresh', async () => {
  const listing = { title: 'PS5', source: { platform: 'ebay', externalId: '123' } };
  const initial = { matches: [{ auction: listing }] };
  const repopulated = { matches: [{ auction: listing }] };
  const populate = jest.fn().mockResolvedValue(repopulated);
  const firstPopulate = jest.fn().mockResolvedValue([initial]);
  Alert.find.mockReturnValue({ sort: () => ({ populate: firstPopulate }) });
  refreshAlertScheduleIfNeeded.mockResolvedValue({ matches: [{ auction: 'auction-id' }], populate });
  const layers = router.stack.find(({ route }) => route?.path === '/' && route.methods.get).route.stack;
  expect(layers[0].handle).toBe(auth);
  const res = { json: jest.fn() };
  await layers[1].handle({ user: { id: 'beta-user' } }, res);

  expect(Alert.find).toHaveBeenCalledWith({ user: 'beta-user' });
  expect(populate).toHaveBeenCalledWith(firstPopulate.mock.calls[0][0]);
  expect(res.json).toHaveBeenCalledWith([{ matches: [{ auction: listing }] }]);
});
