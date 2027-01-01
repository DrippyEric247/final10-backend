import { isAuctionListing, isComparableNewCondition, money } from "./identity.js";

const STOCKX_FEE_RATE = 0.095;

function round2(value) {
  return Math.round(Number(value) * 100) / 100;
}

export function estimateAcquisitionCost(listing = {}) {
  const itemPrice = money(listing.price ?? listing.currentBidPrice ?? listing.buyNowPrice ?? listing.currentBid);
  const shippingKnown = listing.shippingCost != null || listing.freeShipping === true || listing.shippingKnown === true;
  const shipping = listing.freeShipping ? 0 : money(listing.shippingCost);
  const auctionBidOnly = isAuctionListing(listing);
  if (itemPrice == null) {
    return {
      itemPrice: null,
      shipping: null,
      shippingKnown: false,
      total: null,
      complete: false,
      auctionBidOnly,
    };
  }
  if (!shippingKnown || (shipping == null && !listing.freeShipping)) {
    return {
      itemPrice,
      shipping: null,
      shippingKnown: false,
      total: itemPrice,
      complete: false,
      auctionBidOnly,
    };
  }
  return {
    itemPrice,
    shipping: shipping || 0,
    shippingKnown: true,
    total: round2(itemPrice + (shipping || 0)),
    complete: !auctionBidOnly,
    auctionBidOnly,
  };
}

export function buildResaleSpread({ listing = {}, market = {}, feeRate = STOCKX_FEE_RATE } = {}) {
  const acquisition = estimateAcquisitionCost(listing);
  const highestBid = money(market.highestBidAmount);
  const lowestAsk = money(market.lowestAskAmount);
  const sellFaster = money(market.sellFasterAmount);
  const earnMore = money(market.earnMoreAmount);
  const comparableCondition = isComparableNewCondition(listing.condition);
  const auctionBidOnly = Boolean(acquisition.auctionBidOnly);
  const hypothetical = !comparableCondition || auctionBidOnly;

  const quickGross = acquisition.total != null && highestBid != null ? round2(highestBid - acquisition.total) : null;
  const longerGross = acquisition.total != null && lowestAsk != null ? round2(lowestAsk - acquisition.total) : null;

  const feeEvidence = Number.isFinite(feeRate) && feeRate > 0;
  const shippingEvidence = acquisition.shippingKnown;
  let quickNet = null;
  let longerNet = null;
  if (!hypothetical && feeEvidence && shippingEvidence && acquisition.complete && highestBid != null) {
    quickNet = round2(highestBid - round2(highestBid * feeRate) - acquisition.total);
  }
  if (!hypothetical && feeEvidence && shippingEvidence && acquisition.complete && lowestAsk != null) {
    longerNet = round2(lowestAsk - round2(lowestAsk * feeRate) - acquisition.total);
  }

  const missing = [];
  if (acquisition.itemPrice == null) missing.push("eBay price");
  if (!acquisition.shippingKnown) missing.push("eBay shipping");
  if (highestBid == null) missing.push("StockX highest bid");
  if (lowestAsk == null) missing.push("StockX lowest ask");
  if (!feeEvidence) missing.push("StockX fee evidence");
  if (!comparableCondition) missing.push("comparable new/deadstock condition");
  if (auctionBidOnly) missing.push("final auction acquisition cost");

  return {
    acquisition,
    highestBid,
    lowestAsk,
    sellFaster,
    earnMore,
    currency: market.currencyCode || listing.currency || "USD",
    comparableCondition,
    hypothetical,
    auctionBidOnly,
    quickResale: {
      label: hypothetical ? "Hypothetical quick resale comparison" : "Potential quick resale opportunity",
      basis: auctionBidOnly
        ? "The current auction bid is not a final acquisition cost. StockX highest bid is a live bid, not a completed sale."
        : "StockX highest bid is a live bid, not a completed sale.",
      grossSpread: hypothetical ? null : quickGross,
      hypotheticalGrossSpread: hypothetical ? quickGross : null,
      estimatedNetProfit: quickNet,
      guaranteed: false,
    },
    longerTermResale: {
      label: hypothetical ? "Hypothetical longer-term resale comparison" : "Potential longer-term resale opportunity",
      basis: auctionBidOnly
        ? "The current auction bid is not a final acquisition cost. StockX lowest ask is a current asking price, not a completed sale."
        : "StockX lowest ask is a current asking price, not a completed sale.",
      grossSpread: hypothetical ? null : longerGross,
      hypotheticalGrossSpread: hypothetical ? longerGross : null,
      estimatedNetProfit: longerNet,
      sellFasterAmount: sellFaster,
      earnMoreAmount: earnMore,
      guaranteed: false,
    },
    purchaseOpportunity: {
      label: "Best purchase opportunity",
      ebayBelowLowestAsk: acquisition.itemPrice != null && lowestAsk != null ? acquisition.itemPrice < lowestAsk : null,
      guaranteed: false,
    },
    feeRateUsed: feeEvidence ? feeRate : null,
    feeClaim: feeEvidence ? "estimate_from_public_rate_card" : "insufficient",
    missing,
    bidsAreNotSales: true,
    asksAreNotSales: true,
  };
}
