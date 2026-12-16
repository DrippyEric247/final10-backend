const { slimListingPayload } = require('../lib/ebayBetaLimits');

test('slim beta listings retain timing, seller evidence and comparable provenance', () => {
  const timing = '2026-12-17T14:30:00Z';
  const stats = { source: 'sold', min: 70, max: 110, median: 90, confidence: 75, count: 6, rows: [1, 2] };
  const item = slimListingPayload({
    itemId: 'v1|123|0',
    itemEndDate: timing,
    isAuction: true,
    sellerFeedbackPercent: 81,
    sellerFeedbackCount: 14,
    marketStats: stats,
  });
  expect(item).toMatchObject({
    itemEndDate: timing, isAuction: true, sellerFeedbackPercent: 81, sellerFeedbackCount: 14,
    marketStats: { source: 'sold', min: 70, max: 110, median: 90, confidence: 75, count: 6 },
  });
  expect(item.marketStats).not.toHaveProperty('rows');
  expect(slimListingPayload({ itemId: '123' })).toMatchObject({
    itemEndDate: null, sellerFeedbackPercent: null, sellerFeedbackCount: null,
  });
});
