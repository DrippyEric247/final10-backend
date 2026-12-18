const coupon = require('./couponAcquisition');
const resell = require('./resellIntelligence');
const item = require('./itemIntelligence');
const proceeds = require('./marketplaceProceeds');
const alerts = require('./scoutAlertSignals');

module.exports = {
  ...coupon,
  ...resell,
  ...item,
  ...proceeds,
  ...alerts,
};