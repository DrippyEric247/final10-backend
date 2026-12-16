export function auctionListingStableId(item) {
  return String(item?.id ?? item?.itemId ?? item?.itemID ?? item?.listingId ?? "").trim();
}

export function isEndingSoonSniperListing(item) {
  const seconds = Number(item?.secondsRemaining ?? item?.timeRemaining);
  const bids = Number(item?.bidCount);
  return item?.isAuction !== false && seconds > 0 && seconds <= 600 &&
    item?.bidCount != null && item.bidCount !== "" && Number.isFinite(bids) && bids >= 0 && bids <= 3;
}

function isReservedListing(candidate, exclusive) {
  if (!candidate || !exclusive) return false;
  const cId = auctionListingStableId(candidate);
  const eId = auctionListingStableId(exclusive);
  if (cId && cId === eId) return true;
  const normalizedTitle = (item) => String(item.title ?? "").trim().toLowerCase().replace(/\s+/g, " ");
  const reservedTitle = normalizedTitle(exclusive);
  return reservedTitle.length >= 12 && normalizedTitle(candidate) === reservedTitle;
}

export function selectAuctionScoutResults(ranked, { tier, watchlistOnly, watchlistIds }) {
  const eligible = tier === "free"
    ? ranked.slice(1).filter(({ item }) => !isReservedListing(item, ranked[0]?.item))
    : ranked;
  if (!watchlistOnly) return eligible;
  const saved = new Set(watchlistIds.map(String));
  return eligible.filter(({ item }) => saved.has(auctionListingStableId(item)));
}
