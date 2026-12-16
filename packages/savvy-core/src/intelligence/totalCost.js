import { CLAIM_TYPES } from "./constants.js";

function finite(n) {
  const x = Number(n);
  return Number.isFinite(x) ? x : null;
}

/** Mirrors server purchaseCost semantics without Node deps. */
export function evaluateTotalCost(listing = {}) {
  const price = finite(listing.price ?? listing.currentBid ?? listing.buyNowPrice);
  const shipping = finite(listing.shippingCost);
  const feesStated = listing.feesStated === true;
  const fees = feesStated ? finite(listing.fees) : null;

  const shippingKnown = shipping != null && shipping >= 0;
  const feesKnown = fees != null && fees >= 0;
  const priceKnown = price != null && price > 0;

  const disclosedTotal =
    priceKnown && shippingKnown && feesKnown
      ? Math.round((price + shipping + fees) * 100) / 100
      : priceKnown && shippingKnown
        ? Math.round((price + shipping) * 100) / 100
        : priceKnown
          ? price
          : null;

  return {
    itemPrice: priceKnown ? price : null,
    shipping: shippingKnown ? shipping : null,
    fees: feesKnown ? fees : null,
    disclosedTotal,
    complete: Boolean(priceKnown && shippingKnown && feesKnown),
    claimType:
      priceKnown && shippingKnown && feesKnown
        ? CLAIM_TYPES.VERIFIED_FACT
        : priceKnown
          ? CLAIM_TYPES.ESTIMATE
          : CLAIM_TYPES.UNKNOWN,
  };
}