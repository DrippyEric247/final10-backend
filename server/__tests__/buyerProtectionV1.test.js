const { normalizeEbayItemSummary } = require('../services/ebayListingNormalizer');
const { slimListingPayload } = require('../lib/ebayBetaLimits');
const { captureBrowseAuthEvidence } = require('../services/ebayBrowseAuthEvidence');

describe('buyer protection V1 — eBay API surfaces', () => {
  test('listing summary exposes qualifiedPrograms-derived authentication status', () => {
    const normalized = normalizeEbayItemSummary({
      itemId: 'v1|123|0',
      title: 'Nike Dunk Low',
      price: { value: '120', currency: 'USD' },
      qualifiedPrograms: ['AUTHENTICITY_GUARANTEE'],
      seller: { username: 'seller_a', feedbackScore: 1200, feedbackPercentage: '99.2' },
      categories: [{ categoryName: 'Athletic Shoes' }],
      condition: 'New with box',
    });
    expect(normalized.authenticationStatus).toBe('CONFIRMED_ELIGIBLE');
    expect(normalized.authenticityGuaranteeStatus).toBe('eligible');
    expect(slimListingPayload(normalized).authenticationStatus).toBe('CONFIRMED_ELIGIBLE');
  });

  test('missing programs remain NOT_CONFIRMED on slim payload', () => {
    const normalized = normalizeEbayItemSummary({
      itemId: 'v1|456|0',
      title: 'Jordan 1',
      price: { value: '200', currency: 'USD' },
      seller: { username: 'seller_b', feedbackScore: 40 },
    });
    expect(normalized.authenticationStatus).toBe('NOT_CONFIRMED');
    expect(normalized.qualifiedPrograms).toBeNull();
  });

  test('browse evidence captures addOnServices and AUTHENTICITY_VERIFICATION separately from AG', () => {
    const evidence = captureBrowseAuthEvidence({
      qualifiedPrograms: ['AUTHENTICITY_VERIFICATION', 'EBAY_PLUS'],
      addOnServices: [{ name: 'Warranty' }, 'ShippingInsurance'],
      authenticityGuarantee: null,
      condition: 'Pre-owned',
      seller: { feedbackScore: 88 },
    });
    expect(evidence.authenticityVerificationProgramListed).toBe(true);
    expect(evidence.authenticityGuaranteeObjectPresent).toBe(false);
    expect(evidence.ebayPlusProgramListed).toBe(true);
    expect(evidence.addOnServices).toEqual(['Warranty', 'ShippingInsurance']);
    expect(normalizeEbayItemSummary({
      itemId: '1',
      title: 'Watch',
      price: { value: '10', currency: 'USD' },
      qualifiedPrograms: ['AUTHENTICITY_VERIFICATION'],
    }).authenticationStatus).toBe('NOT_ELIGIBLE');
  });
});