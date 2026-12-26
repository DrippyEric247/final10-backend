const coupon = require('./couponAcquisition');
const resell = require('./resellIntelligence');
const item = require('./itemIntelligence');
const proceeds = require('./marketplaceProceeds');
const alerts = require('./scoutAlertSignals');
const search = require('./searchIntelligence');

module.exports = {
  ...coupon,
  ...resell,
  ...item,
  ...proceeds,
  ...alerts,
  ...search,
};
