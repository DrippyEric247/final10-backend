import {
  listingToDealIntelligence,
  hasVerifiedSoldPriceEvidence,
  normalizeListingForDealIntelligence,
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

  it("uses verified sold range only with stats + confidence", () => {
    const item = {
      itemId: "a",
      title: "PS5",
      price: 300,
      marketConfidence: 80,
      marketStats: { median: 400, low: 350, high: 450, count: 12 },
    };
    expect(hasVerifiedSoldPriceEvidence(item)).toBe(true);
    const intel = listingToDealIntelligence(item);
    expect(intel.marketValues.verifiedSoldRange).toMatchObject({ low: 350, high: 450 });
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