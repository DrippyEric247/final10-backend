import {
  computeCouponAcquisition,
  ROLEX_SUBMARINER_COUPON_FIXTURE,
} from '../scoutIntelligence/couponAcquisition';
import { analyzeQuickFlip } from '../scoutIntelligence/resellIntelligence';

describe('client scout intelligence', () => {
  it('Rolex coupon max discount fixture', () => {
    const { listPrice, coupon, shipping, expected } = ROLEX_SUBMARINER_COUPON_FIXTURE;
    const result = computeCouponAcquisition({ listPrice, coupon, shipping });
    expect(result.acquisitionBeforeTax).toBe(expected.acquisitionBeforeTax);
  });

  it('negative resale when market missing', () => {
    const flip = analyzeQuickFlip({ listing: { buyNowPrice: 50, title: 'Widget' } });
    expect(flip.supported).toBe(false);
  });
});