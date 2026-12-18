import { isEndingSoonSniperListing, selectAuctionScoutResults } from "../auctionScoutVisibility";

const top = { item: { id: "1", title: "Reserved eBay First Pick" } };
const next = { item: { id: "2", title: "Available eBay Listing" } };

test("the singleton remains exclusive without suppressing it for Savvy+", () => {
  expect(selectAuctionScoutResults([top], { tier: "free" })).toEqual([]);
  expect(selectAuctionScoutResults([top], { tier: "plus" })).toEqual([top]);
});

test("a saved public listing stays visible without exposing the reserved listing", () => {
  const duplicate = { item: { itemId: "1", title: "Different API title" } };
  const opts = { tier: "free", watchlistOnly: true, watchlistIds: ["1", "2"] };
  expect(selectAuctionScoutResults([top, duplicate, next], opts)).toEqual([next]);
  expect(selectAuctionScoutResults([top, next], { ...opts, watchlistIds: ["1"] })).toEqual([]);
});

test("the ending-soon filter reads the current beta payload and excludes ended/fixed-price listings", () => {
  const active = { isAuction: true, bidCount: 2, secondsRemaining: 400 };
  expect(isEndingSoonSniperListing(active)).toBe(true);
  expect(isEndingSoonSniperListing({ ...active, secondsRemaining: undefined, timeRemaining: 500 })).toBe(true);
  expect(isEndingSoonSniperListing({ ...active, secondsRemaining: 0 })).toBe(false);
  expect(isEndingSoonSniperListing({ ...active, isAuction: false })).toBe(false);
});
