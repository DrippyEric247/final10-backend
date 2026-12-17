/**
 * Marketplace coupon → true acquisition cost (server + mirrored on client).
 * Never fabricates promotions; surfaces verification and eligibility limits.
 */

const VERIFICATION = Object.freeze({
  VERIFIED: 'verified',
  CONDITIONAL: 'conditional',
  UNVERIFIED: 'unverified',
  UNAVAILABLE: 'unavailable',
});

function round2(n) {
  return Math.round(n * 100) / 100;
}

function parseDate(value) {
  if (!value) return null;
  const d = new Date(value);
  return Number.isFinite(d.getTime()) ? d : null;
}

/**
 * @param {object} promo
 * @param {number} listPrice
 */
function rawDiscountAmount(promo, listPrice) {
  const price = Number(listPrice);
  if (!Number.isFinite(price) || price <= 0) return 0;
  const kind = String(promo?.discountKind || promo?.kind || '').toLowerCase();
  if (kind === 'fixed' || kind === 'fixed_amount' || promo?.fixedDiscount != null) {
    const fixed = Number(promo.fixedDiscount ?? promo.amount);
    return Number.isFinite(fixed) && fixed > 0 ? Math.min(price, fixed) : 0;
  }
  const pct = Number(promo.percentOff ?? promo.percentage ?? promo.percent);
  if (!Number.isFinite(pct) || pct <= 0) return 0;
  let amount = (price * pct) / 100;
  const cap = Number(promo.maxDiscount ?? promo.maximumDiscount);
  if (Number.isFinite(cap) && cap >= 0) amount = Math.min(amount, cap);
  return amount;
}

function couponExpired(promo, now = new Date()) {
  const exp = parseDate(promo?.expiresAt ?? promo?.expiration);
  if (!exp) return false;
  return exp.getTime() < now.getTime();
}

function minimumPurchaseMet(promo, listPrice) {
  const min = Number(promo?.minimumPurchase ?? promo?.minPurchase);
  if (!Number.isFinite(min) || min <= 0) return true;
  return Number(listPrice) >= min;
}

/**
 * @param {object} input
 * @param {number} input.listPrice Original item price before coupon
 * @param {number} [input.shipping]
 * @param {number} [input.tax] Estimated purchase tax when known
 * @param {object|null} [input.coupon]
 * @param {boolean} [input.customerEligible] false when coupon is account-specific and not verified for this user
 * @param {Date} [now]
 */
function computeCouponAcquisition(input, now = new Date()) {
  const listPrice = Number(input?.listPrice);
  const shippingRaw = input?.shipping;
  const shipping = shippingRaw == null ? null : Number(shippingRaw);
  const taxRaw = input?.tax;
  const tax = taxRaw == null ? 0 : Number(taxRaw);
  const coupon = input?.coupon || null;
  const customerEligible = input?.customerEligible !== false;

  const base = {
    listPrice: Number.isFinite(listPrice) ? round2(listPrice) : null,
    shipping: Number.isFinite(shipping) ? round2(shipping) : shipping === null ? null : 0,
    taxEstimate: Number.isFinite(tax) ? round2(tax) : null,
    coupon: null,
    itemDiscount: 0,
    discountedItemPrice: null,
    acquisitionBeforeTax: null,
    acquisitionTotal: null,
    verificationStatus: VERIFICATION.UNAVAILABLE,
    limitation: 'No marketplace coupon was supplied. True cost uses list price + known shipping.',
    applied: false,
    sourceUrl: null,
    lastVerifiedAt: null,
  };

  if (!Number.isFinite(listPrice) || listPrice <= 0) {
    return { ...base, limitation: 'List price missing; acquisition cost cannot be computed.' };
  }

  if (!coupon) {
    const ship = base.shipping;
    const beforeTax = ship == null ? listPrice : listPrice + ship;
    return {
      ...base,
      discountedItemPrice: round2(listPrice),
      acquisitionBeforeTax: round2(beforeTax),
      acquisitionTotal: round2(beforeTax + (Number.isFinite(tax) ? tax : 0)),
    };
  }

  const verificationStatus =
    coupon.verificationStatus ||
    (coupon.verified === true ? VERIFICATION.VERIFIED : coupon.verified === false ? VERIFICATION.UNVERIFIED : VERIFICATION.CONDITIONAL);

  const promo = {
    discountKind: coupon.discountKind || coupon.kind || (coupon.percentOff != null ? 'percentage' : coupon.fixedDiscount != null ? 'fixed' : 'percentage'),
    percentOff: coupon.percentOff ?? coupon.percentage ?? coupon.percent,
    fixedDiscount: coupon.fixedDiscount ?? coupon.fixedAmount,
    maxDiscount: coupon.maxDiscount ?? coupon.maximumDiscount,
    minimumPurchase: coupon.minimumPurchase ?? coupon.minPurchase,
    expiresAt: coupon.expiresAt ?? coupon.expiration,
    code: coupon.code || coupon.couponCode,
    accountSpecific: Boolean(coupon.accountSpecific || coupon.accountOnly),
    sourceUrl: coupon.sourceUrl,
    lastVerifiedAt: coupon.lastVerifiedAt,
  };

  if (couponExpired(promo, now)) {
    const ship = base.shipping;
    const beforeTax = ship == null ? listPrice : listPrice + ship;
    return {
      ...base,
      coupon: { ...promo, verificationStatus, status: 'expired' },
      verificationStatus,
      limitation: 'Coupon is expired; using list price.',
      discountedItemPrice: round2(listPrice),
      acquisitionBeforeTax: round2(beforeTax),
      acquisitionTotal: round2(beforeTax + (Number.isFinite(tax) ? tax : 0)),
    };
  }

  if (!minimumPurchaseMet(promo, listPrice)) {
    const ship = base.shipping;
    const beforeTax = ship == null ? listPrice : listPrice + ship;
    return {
      ...base,
      coupon: { ...promo, verificationStatus, status: 'below_minimum' },
      verificationStatus,
      limitation: 'Minimum purchase not met for this coupon.',
      discountedItemPrice: round2(listPrice),
      acquisitionBeforeTax: round2(beforeTax),
      acquisitionTotal: round2(beforeTax + (Number.isFinite(tax) ? tax : 0)),
    };
  }

  if (promo.accountSpecific && !customerEligible) {
    const discount = rawDiscountAmount(promo, listPrice);
    const ship = base.shipping;
    const beforeTax = ship == null ? listPrice : listPrice + ship;
    return {
      ...base,
      coupon: { ...promo, verificationStatus, status: 'ineligible' },
      verificationStatus: VERIFICATION.CONDITIONAL,
      limitation: 'Coupon may be account-specific. Eligibility for your account is not verified.',
      itemDiscount: round2(discount),
      discountedItemPrice: round2(listPrice),
      acquisitionBeforeTax: round2(beforeTax),
      acquisitionTotal: round2(beforeTax + (Number.isFinite(tax) ? tax : 0)),
    };
  }

  const itemDiscount = rawDiscountAmount(promo, listPrice);
  const discountedItemPrice = round2(Math.max(0, listPrice - itemDiscount));
  const ship = base.shipping;
  const beforeTax = ship == null ? discountedItemPrice : discountedItemPrice + ship;
  const applied =
    itemDiscount > 0 &&
    verificationStatus !== VERIFICATION.UNAVAILABLE &&
    verificationStatus !== VERIFICATION.UNVERIFIED;

  let limitation = '';
  if (verificationStatus === VERIFICATION.UNVERIFIED) {
    limitation = 'Promotion is unverified; discount shown for planning only.';
  } else if (verificationStatus === VERIFICATION.CONDITIONAL) {
    limitation = 'Promotion is conditional; confirm eligibility at checkout.';
  } else if (applied) {
    limitation = '';
  }

  return {
    listPrice: round2(listPrice),
    shipping: base.shipping,
    taxEstimate: Number.isFinite(tax) ? round2(tax) : null,
    coupon: {
      ...promo,
      verificationStatus,
      status: applied ? 'applied' : verificationStatus === VERIFICATION.UNVERIFIED ? 'unverified' : 'conditional',
    },
    itemDiscount: round2(itemDiscount),
    discountedItemPrice,
    acquisitionBeforeTax: round2(beforeTax),
    acquisitionTotal: round2(beforeTax + (Number.isFinite(tax) ? tax : 0)),
    verificationStatus,
    limitation,
    applied,
    sourceUrl: promo.sourceUrl || null,
    lastVerifiedAt: promo.lastVerifiedAt || null,
  };
}

/** Test fixture — not a live opportunity. */
const ROLEX_SUBMARINER_COUPON_FIXTURE = Object.freeze({
  product: 'Rolex Submariner Date (fixture)',
  listPrice: 13253.07,
  coupon: {
    code: 'SHOPGIFTS20',
    percentOff: 20,
    maxDiscount: 500,
    verificationStatus: VERIFICATION.VERIFIED,
    sourceUrl: 'https://example.test/fixture/rolex-sub-coupon',
    lastVerifiedAt: '2026-12-17T00:00:00.000Z',
  },
  shipping: 195,
  expected: {
    itemDiscount: 500,
    discountedItemPrice: 12753.07,
    acquisitionBeforeTax: 12948.07,
  },
});

function extractListingCoupon(item) {
  if (!item || typeof item !== 'object') return null;
  const direct = item.coupon || item.marketCoupon || item.promotion;
  if (direct && typeof direct === 'object') return direct;
  const promos = item.promotions || item.availableCoupons;
  if (Array.isArray(promos) && promos[0]) return promos[0];
  return null;
}

function acquisitionFromListing(item, options = {}) {
  const price = Number(
    item?.buyNowPrice ?? item?.currentBidPrice ?? item?.currentBid ?? item?.price
  );
  const free = Boolean(item?.freeShipping || item?.shippingFree);
  const rawShipping = Number(item?.shippingCost);
  const shipping =
    free ? 0 : Number.isFinite(rawShipping) && rawShipping >= 0 ? rawShipping : options.shipping ?? null;
  const coupon = extractListingCoupon(item);
  return computeCouponAcquisition({
    listPrice: price,
    shipping,
    tax: options.tax ?? item?.estimatedTax,
    coupon,
    customerEligible: options.customerEligible,
  });
}

module.exports = {
  VERIFICATION,
  computeCouponAcquisition,
  acquisitionFromListing,
  extractListingCoupon,
  ROLEX_SUBMARINER_COUPON_FIXTURE,
};