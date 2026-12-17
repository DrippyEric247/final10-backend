const { estimateEbaySellerFee, feeScheduleForCategory } = require('./ebaySellingFees');

const CHANNELS = Object.freeze({
  ebay: {
    id: 'ebay',
    label: 'eBay',
    integration: 'live',
    feeModel: 'ebay_schedule',
  },
  facebook_marketplace: {
    id: 'facebook_marketplace',
    label: 'Facebook Marketplace',
    integration: 'manual',
    feeModel: 'zero',
    note: 'No Final10 live fee API; default assumes no platform fee. Local meetup risks apply.',
  },
  stockx: {
    id: 'stockx',
    label: 'StockX',
    integration: 'manual',
    feeModel: 'percent',
    defaultRate: 0.095,
    note: 'Estimated seller fee from public rate cards; verify before listing.',
  },
  mercari: {
    id: 'mercari',
    label: 'Mercari',
    integration: 'manual',
    feeModel: 'percent',
    defaultRate: 0.129,
    note: 'Estimated platform + payment fee.',
  },
  offerup: {
    id: 'offerup',
    label: 'OfferUp',
    integration: 'manual',
    feeModel: 'percent',
    defaultRate: 0.129,
    note: 'Shipped sales fee estimate; local sales may differ.',
  },
  private_sale: {
    id: 'private_sale',
    label: 'Private sale',
    integration: 'manual',
    feeModel: 'zero',
    note: 'No platform protection; arrange payment and authenticity checks yourself.',
  },
});

function round2(n) {
  return Math.round(n * 100) / 100;
}

function platformFee(channelId, grossProceeds, categoryHint) {
  const ch = CHANNELS[channelId] || CHANNELS.ebay;
  const gross = Number(grossProceeds);
  if (!Number.isFinite(gross) || gross <= 0) return { fee: null, claimType: 'estimate', channel: ch };

  if (ch.feeModel === 'zero') {
    return { fee: 0, claimType: 'manual', channel: ch, basis: 'user-configurable; default zero' };
  }
  if (ch.feeModel === 'percent') {
    return {
      fee: round2(gross * (ch.defaultRate || 0.1)),
      claimType: 'estimate',
      channel: ch,
      basis: `public ${Math.round((ch.defaultRate || 0) * 1000) / 10}% rate`,
    };
  }
  if (ch.feeModel === 'ebay_schedule') {
    const scheduleId = feeScheduleForCategory(categoryHint);
    const est = estimateEbaySellerFee(gross, scheduleId);
    return { fee: est.amount, claimType: est.claimType, channel: ch, scheduleId, source: est.source };
  }
  return { fee: null, claimType: 'unknown', channel: ch };
}

/**
 * @param {object} input
 * @param {number} input.resalePrice
 * @param {string} [input.channelId]
 * @param {number} [input.outboundShipping]
 * @param {number} [input.packaging]
 * @param {number} [input.insurance]
 * @param {number} [input.otherExpenses]
 * @param {string} [categoryHint]
 */
function estimateNetProceeds(input, categoryHint = '') {
  const resale = Number(input?.resalePrice);
  if (!Number.isFinite(resale) || resale <= 0) {
    return { netProceeds: null, evidenceConfidence: 0, insufficient: true };
  }
  const outbound = Number(input?.outboundShipping) || 0;
  const packaging = Number(input?.packaging) || 0;
  const insurance = Number(input?.insurance) || 0;
  const other = Number(input?.otherExpenses) || 0;
  const channelId = input?.channelId || 'ebay';
  const feeLine = platformFee(channelId, resale + outbound, categoryHint);
  const fee = Number(feeLine.fee) || 0;
  const net = resale - fee - outbound - packaging - insurance - other;
  const integration = CHANNELS[channelId]?.integration || 'manual';
  const evidenceConfidence = integration === 'live' ? 0.72 : 0.48;

  return {
    channelId,
    channelLabel: CHANNELS[channelId]?.label || channelId,
    integration,
    claimType: feeLine.claimType,
    grossResale: round2(resale),
    marketplaceFee: round2(fee),
    outboundShipping: round2(outbound),
    packaging: round2(packaging),
    insurance: round2(insurance),
    otherExpenses: round2(other),
    netProceeds: round2(net),
    evidenceConfidence,
    note: CHANNELS[channelId]?.note || null,
    feeSource: feeLine.source || null,
  };
}

function compareChannels(input, categoryHint = '') {
  const ids = Object.keys(CHANNELS);
  const rows = ids.map((id) =>
    estimateNetProceeds({ ...input, channelId: id }, categoryHint)
  );
  rows.sort((a, b) => (b.netProceeds ?? -1) - (a.netProceeds ?? -1));
  return rows.map((row, index) => ({ ...row, rank: index + 1 }));
}

module.exports = {
  CHANNELS,
  estimateNetProceeds,
  compareChannels,
  platformFee,
};