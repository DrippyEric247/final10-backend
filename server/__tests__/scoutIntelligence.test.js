const {
  computeCouponAcquisition,
  ROLEX_SUBMARINER_COUPON_FIXTURE,
  VERIFICATION,
  analyzeQuickFlip,
  analyzeBuyEnjoyResell,
  analyzeHoldValue,
  scoreResellOpportunity,
  buildItemIntelligence,
  compareChannels,
  detectIntelligenceAlertSignals,
} = require('../lib/scoutIntelligence');

describe('coupon acquisition', () => {
  it('caps percentage discount (Rolex fixture)', () => {
    const { listPrice, coupon, shipping, expected } = ROLEX_SUBMARINER_COUPON_FIXTURE;
    const result = computeCouponAcquisition({ listPrice, coupon, shipping });
    expect(result.itemDiscount).toBe(expected.itemDiscount);
    expect(result.discountedItemPrice).toBe(expected.discountedItemPrice);
    expect(result.acquisitionBeforeTax).toBe(expected.acquisitionBeforeTax);
    expect(result.applied).toBe(true);
  });

  it('handles fixed-dollar coupon', () => {
    const result = computeCouponAcquisition({
      listPrice: 400,
      shipping: 0,
      coupon: { kind: 'fixed', fixedDiscount: 50, verificationStatus: VERIFICATION.VERIFIED },
    });
    expect(result.itemDiscount).toBe(50);
    expect(result.discountedItemPrice).toBe(350);
  });

  it('rejects expired coupon', () => {
    const result = computeCouponAcquisition({
      listPrice: 200,
      coupon: {
        percentOff: 15,
        expiresAt: '2020-01-01T00:00:00.000Z',
        verificationStatus: VERIFICATION.VERIFIED,
      },
    });
    expect(result.applied).toBe(false);
    expect(result.discountedItemPrice).toBe(200);
  });

  it('does not apply account-specific coupon without eligibility', () => {
    const result = computeCouponAcquisition({
      listPrice: 1000,
      coupon: { percentOff: 10, accountSpecific: true, verificationStatus: VERIFICATION.VERIFIED },
      customerEligible: false,
    });
    expect(result.applied).toBe(false);
    expect(result.discountedItemPrice).toBe(1000);
  });
});

describe('resell intelligence', () => {
  const listing = {
    title: 'Sony PlayStation 5 Disc Console',
    buyNowPrice: 380,
    shippingCost: 15,
    marketValue: 520,
    marketConfidence: 'high',
    marketStats: { count: 8, evidenceType: 'verified_completed_sale' },
    marketEvidenceType: 'verified_completed_sale',
    trustScore: 88,
    condition: 'Used',
  };

  it('computes positive quick flip when market evidence is strong', () => {
    const flip = analyzeQuickFlip({ listing, sellChannelId: 'ebay' });
    expect(flip.supported).toBe(true);
    expect(flip.estimatedNetProfit).toBeGreaterThan(0);
  });

  it('reports insufficient data without market value', () => {
    const flip = analyzeQuickFlip({ listing: { buyNowPrice: 100, title: 'Mystery widget' } });
    expect(flip.supported).toBe(false);
  });

  it('scores resale opportunity with evidence floor', () => {
    const scored = scoreResellOpportunity(listing);
    expect(scored.qualifying).toBe(true);
    expect(scored.score).toBeGreaterThan(0);
  });

  it('buy enjoy resell returns four horizons', () => {
    const enjoy = analyzeBuyEnjoyResell({ listing });
    expect(enjoy.horizons).toHaveLength(4);
    expect(enjoy.horizons[0].days).toBe(30);
  });

  it('hold value returns quick sell and hold bands', () => {
    const hold = analyzeHoldValue({ listing });
    expect(hold.supported).toBe(true);
    expect(hold.quickSellValue).toBeLessThan(hold.holdValue);
  });
});

describe('marketplace comparison', () => {
  it('ranks channels by net proceeds', () => {
    const rows = compareChannels({ resalePrice: 500, outboundShipping: 10, packaging: 5 }, 'watch');
    expect(rows[0].netProceeds).toBeGreaterThanOrEqual(rows[rows.length - 1].netProceeds);
    expect(rows.find((r) => r.channelId === 'ebay').integration).toBe('live');
    expect(rows.find((r) => r.channelId === 'facebook_marketplace').claimType).toBe('manual');
  });
});

describe('item intelligence bundle', () => {
  it('separates asking vs verified labels', () => {
    const intel = buildItemIntelligence({
      listing: {
        title: 'Test GPU',
        buyNowPrice: 200,
        marketValue: 260,
        marketEvidenceType: 'active_asking_price',
        marketConfidence: 'medium',
      },
    });
    expect(intel.valuation.evidenceLabel).toBe('asking_benchmark');
    expect(intel.trueAcquisitionCost.discountedItemPrice).toBe(200);
  });
});

describe('alert signals', () => {
  it('emits coupon acquisition improvement copy', () => {
    const signals = detectIntelligenceAlertSignals(
      { acquisitionTotal: 13000, couponCode: 'OLD' },
      { acquisitionTotal: 12500, couponCode: 'NEW' }
    );
    expect(signals.some((s) => s.kind === 'coupon_new')).toBe(true);
    expect(signals[0].body).toMatch(/\$500/);
  });
});