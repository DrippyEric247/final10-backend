/** eBay US seller fee estimates — source-backed, not live API. */

const FEE_SOURCE = Object.freeze({
  url: 'https://www.ebay.com/help/selling/fees-credits-invoices/selling-fees?id=4822',
  retrievedAt: '2026-12-17T04:40:00.000Z',
  claimType: 'estimate',
});

const PER_ORDER_FEE = Object.freeze({ upTo10: 0.3, over10: 0.4 });

const SCHEDULES = Object.freeze({
  most_categories: {
    label: 'Most categories',
    kind: 'marginal',
    bands: [
      { upTo: 7500, rate: 0.136 },
      { upTo: Infinity, rate: 0.0235 },
    ],
    perOrderFee: true,
  },
  watches: {
    label: 'Watches',
    kind: 'marginal',
    bands: [
      { upTo: 1000, rate: 0.15 },
      { upTo: 7500, rate: 0.065 },
      { upTo: Infinity, rate: 0.03 },
    ],
    perOrderFee: true,
  },
  athletic_shoes: {
    label: 'Athletic shoes',
    kind: 'threshold',
    threshold: 150,
    atOrAbove: { rate: 0.08, perOrderFee: false },
    below: { rate: 0.136, perOrderFee: true },
  },
});

function round2(n) {
  return Math.round(n * 100) / 100;
}

function perOrder(amount) {
  return amount <= 10 ? PER_ORDER_FEE.upTo10 : PER_ORDER_FEE.over10;
}

function marginal(amount, bands) {
  let fee = 0;
  let floor = 0;
  for (const band of bands) {
    if (amount <= floor) break;
    const slice = Math.min(amount, band.upTo) - floor;
    fee += slice * band.rate;
    floor = band.upTo;
  }
  return fee;
}

function estimateEbaySellerFee(saleAmount, scheduleId = 'most_categories') {
  const schedule = SCHEDULES[scheduleId] || SCHEDULES.most_categories;
  const amount = Number(saleAmount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { amount: null, scheduleId, source: FEE_SOURCE, claimType: 'estimate' };
  }
  let fee = 0;
  let orderFee = false;
  if (schedule.kind === 'marginal') {
    fee = marginal(amount, schedule.bands);
    orderFee = schedule.perOrderFee;
  } else if (schedule.kind === 'threshold') {
    const tier = amount >= schedule.threshold ? schedule.atOrAbove : schedule.below;
    fee = amount * tier.rate;
    orderFee = tier.perOrderFee;
  }
  if (orderFee) fee += perOrder(amount);
  return {
    amount: round2(fee),
    scheduleId: SCHEDULES[scheduleId] ? scheduleId : 'most_categories',
    scheduleLabel: schedule.label,
    source: FEE_SOURCE,
    claimType: 'estimate',
  };
}

function feeScheduleForCategory(categoryHint = '') {
  const c = String(categoryHint || '').toLowerCase();
  if (/watch|rolex|submariner|omega/.test(c)) return 'watches';
  if (/sneaker|jordan|yeezy|dunk/.test(c)) return 'athletic_shoes';
  return 'most_categories';
}

module.exports = {
  FEE_SOURCE,
  estimateEbaySellerFee,
  feeScheduleForCategory,
};