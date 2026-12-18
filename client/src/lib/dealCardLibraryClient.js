import api from "../services/authService";
import { listingToDealIntelligence } from "./listingToDealIntelligence";

export function watchPayloadFromItem(item, intelligence) {
  const intel = intelligence || listingToDealIntelligence(item);
  const listing = intel?.listing || {};
  return {
    title: listing.title || item?.title || "",
    image: listing.imageUrl || item?.imageUrl || item?.image || "",
    url: listing.sourceUrl || item?.itemWebUrl || item?.url || "",
    price: listing.price,
    currency: listing.currency,
    condition: listing.condition,
    brand: intel?.productIdentity?.brand,
    model: intel?.productIdentity?.model,
    category: listing.category,
    description: listing.shortDescription,
    shipping: listing.freeShipping ? "Free shipping" : listing.shippingCost != null ? `Shipping ${listing.shippingCost}` : "",
    aspects: listing.aspects,
    rarityTier: intel?.rarity?.tier,
    isAuction: listing.isAuction,
    endsAt: listing.endsAtMs ? new Date(listing.endsAtMs).toISOString() : null,
    cardSnapshot: {
      rarityTier: intel?.rarity?.tier || null,
      listing,
      productIdentity: intel?.productIdentity || null,
      marketValues: intel?.marketValues || null,
    },
  };
}

export function libraryEntryToIntelligence(entry) {
  const intel = listingToDealIntelligence({
    itemId: entry.listingId,
    title: entry.title,
    price: entry.price,
    imageUrl: entry.image,
    url: entry.url,
    condition: entry.condition,
    shortDescription: entry.description,
    category: entry.category,
    brand: entry.brand,
    model: entry.model,
    localizedAspects: entry.aspects,
    freeShipping: entry.shipping === "Free shipping",
    isAuction: entry.isAuction,
    itemEndDate: entry.endsAt,
  });
  if (!intel) return null;
  if (entry.rarityTier) intel.rarity = { ...(intel.rarity || {}), tier: entry.rarityTier };
  if (entry.availabilityStatus && intel.listing) intel.listing.availability = entry.availabilityStatus;
  if (entry.availabilityStatus === "Ended or sold" && intel.listing?.isAuction) intel.listing.secondsRemaining = 0;
  if (entry.cardSnapshot?.marketValues) intel.marketValues = entry.cardSnapshot.marketValues;
  return intel;
}

export async function getDealCardWatchlist() {
  const { data } = await api.get("/promotions/watchlist");
  return data.items || [];
}

export async function removeDealCardWatch(listingId) {
  const { data } = await api.delete(`/promotions/watch/${encodeURIComponent(listingId)}`);
  return data;
}

export async function setDealCardPriceAlert(listingId, enabled) {
  const { data } = await api.patch(`/promotions/watch/${encodeURIComponent(listingId)}/price-alert`, { enabled });
  return data;
}

export async function refreshDealCardWatchlist() {
  const { data } = await api.post("/promotions/watchlist/refresh");
  return data.items || [];
}

export async function getDealCardCollection() {
  const { data } = await api.get("/deal-cards/collection");
  return data.items || [];
}

export async function addDealCardToCollection(payload) {
  const { data } = await api.post("/deal-cards/collection", payload);
  return data;
}

export async function verifyDealCardPurchase(listingId) {
  const { data } = await api.post(`/deal-cards/collection/${encodeURIComponent(listingId)}/verify`);
  return data;
}

export async function recordDealCardResale(listingId, payload) {
  const { data } = await api.post(`/deal-cards/collection/${encodeURIComponent(listingId)}/resale`, payload);
  return data;
}
