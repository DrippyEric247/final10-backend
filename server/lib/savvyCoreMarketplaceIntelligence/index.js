export * from "./identity.js";
export * from "./match.js";
export * from "./spread.js";
export * from "./cache.js";

export const MARKETPLACE_EVIDENCE_CLASSES = Object.freeze({
  LIVE_BID: "live_bid",
  LIVE_ASK: "live_ask",
  SELLING_RECOMMENDATION: "selling_recommendation",
  COMPLETED_SALE: "completed_sale",
  DERIVED_ESTIMATE: "derived_estimate",
});

export const STOCKX_FOUNDER_ATTRIBUTION =
  "StockX market data is shown for authorized founder testing only. Highest bid and lowest ask are live marketplace quotes, not completed sales.";
