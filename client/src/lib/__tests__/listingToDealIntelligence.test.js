import {
  listingToDealIntelligence,
  hasVerifiedSoldPriceEvidence,
  normalizeListingForDealIntelligence,
  alertAuctionToListing,
} from "../listingToDealIntelligence";
import { DATA_ORIGINS } from "@savvy/core/intelligence";

describe("listingToDealIntelligence", () => {
  it("labels live eBay derivative origin", () => {
    const intel = listingToDealIntelligence({
      itemId: "v1|123|0",
      title: "Sony PlayStation 5 Disc Console",
      price: 399,
      imageUrl: "https://i.ebayimg.com/x.jpg",
      itemWebUrl: "https://www.ebay.com/itm/123",
      trustScore: 72,
      marketConfidence: 20,
    });
    expect(intel.dataOrigin).toBe(DATA_ORIGINS.LIVE_LISTING_API);
    expect(intel.listing.listingId).toBe("v1|123|0");
    expect(intel.marketValues.verifiedSoldRange).toBeNull();
    expect(intel.marketValues.potentialSavings).toBeFalsy();
  });

  it("uses verified sold range only with stats + confidence when publicly rolled out", () => {
    const prev = process.env.SCOUT_INTEL_PUBLIC_MARKET_VALUE;
    process.env.SCOUT_INTEL_PUBLIC_MARKET_VALUE = "true";
    const item = {
      itemId: "a",
      title: "PS5",
      price: 300,
      marketConfidence: 80,
      marketStats: { source: "sold", median: 400, min: 350, max: 450, count: 12 },
    };
    expect(hasVerifiedSoldPriceEvidence(item)).toBe(true);
    const intel = listingToDealIntelligence(item);
    expect(intel.marketValues.verifiedSoldRange).toMatchObject({ low: 350, high: 450 });
    if (prev === undefined) delete process.env.SCOUT_INTEL_PUBLIC_MARKET_VALUE;
    else process.env.SCOUT_INTEL_PUBLIC_MARKET_VALUE = prev;
  });

  it("does not promote asking prices or incomplete sold data to verified facts", () => {
    const stats = { median: 400, min: 350, max: 450, count: 12 };
    for (const [marketStats, marketConfidence] of [
      [{ ...stats, source: "active" }, 80],
      [{ ...stats, source: "sold", count: undefined }, 80],
      [{ ...stats, source: "sold", min: null }, 80],
      [{ ...stats, source: "sold" }, undefined],
    ]) {
      expect(hasVerifiedSoldPriceEvidence({ marketStats, marketConfidence })).toBe(false);
    }
  });

  it("keeps bid, currency, seller evidence and matching eBay URL on hybrid listings", () => {
    const intel = listingToDealIntelligence({
      itemId: "v1|127580381828|0",
      title: "PlayStation 5 Slim",
      currentBidPrice: 205.5,
      buyNowPrice: 450,
      itemWebUrl: "https://www.ebay.com/itm/127580381829",
      currency: "CAD",
      isAuction: true,
      isBuyNow: true,
      secondsRemaining: 150,
      sellerUsername: "test-seller",
      sellerFeedbackPercent: 80,
      sellerFeedbackCount: 20,
      shippingCost: null,
    });
    expect(intel.listing).toMatchObject({
      price: 205.5, currency: "CAD", secondsRemaining: 150, isAuction: true,
      sourceUrl: "https://www.ebay.com/itm/127580381828",
    });
    expect(intel.sellerEvidence.warnings.length).toBeGreaterThan(0);
    expect(intel.totalCost.shipping).toBeNull();
    expect(intel.dataFreshness.observedAt).toBeNull();
  });

  it("does not turn blank pricing and default timing into real facts", () => {
    const intel = listingToDealIntelligence({ title: "PS5", isAuction: true, secondsRemaining: 0 });
    expect(intel.listing).toMatchObject({ price: null, secondsRemaining: null, sourceUrl: null });
  });

  it("uses the populated Alerts eBay source rather than its Mongo ID or stale countdown", () => {
    const listing = alertAuctionToListing({
      _id: "507f1f77bcf86cd799439011",
      title: "PS5",
      timeRemaining: 30,
      source: { platform: "ebay", externalId: "127580381828", url: "https://www.ebay.ca/itm/127580381828" },
    });
    expect(listing).toMatchObject({
      itemId: "127580381828", itemWebUrl: "https://www.ebay.ca/itm/127580381828", secondsRemaining: null,
    });
    expect(alertAuctionToListing({ title: "PS5", source: { platform: "mercari" } })).toBeNull();
  });

  it("never labels an eBay fallback sample as live or links it to a real purchase", () => {
    const intel = listingToDealIntelligence({
      itemId: "f10-mock-ps5-1", itemWebUrl: "https://www.ebay.com/itm/123", title: "Sample PS5",
    });
    expect(intel.dataOrigin).toBe(DATA_ORIGINS.SYNTHETIC_FIXTURE);
    expect(intel.listing.sourceUrl).toBeNull();
  });

  it("normalizes auction legacy shape", () => {
    const n = normalizeListingForDealIntelligence({
      id: "mongo1",
      title: "Rolex Submariner",
      currentBid: 8800,
      timeRemaining: 600,
      url: "https://www.ebay.com/itm/99",
    });
    expect(n.itemId).toBe("mongo1");
    expect(n.secondsRemaining).toBe(600);
    expect(n.price).toBe(8800);
  });
});