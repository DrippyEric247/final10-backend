import {
  createEmptyDealIntelligence,
  DATA_ORIGINS,
  CLAIM_TYPES,
  matchProductIdentity,
  evaluateTotalCost,
  assessDealRarity,
} from "@savvy/core/intelligence";
import { normalizeBestMoveListing, resolveDirectItemUrl } from "./bestMoveListingValidation";
import { buildSellerTrustEvidence, sellerTrustEvidenceSummary } from "./sellerTrustEvidence";
import { evaluateTrustScore, trustScoreInputFromListing } from "./trustScoreEngine";

export function normalizeListingForDealIntelligence(item) {
  if (!item || typeof item !== "object") return null;
  const id = item.itemId ?? item.id ?? item.listingId;
  const imageUrl =
    item.imageUrl ||
    item.image ||
    (Array.isArray(item.images) ? item.images[0] : null);
  const secondsRemaining =
    item.secondsRemaining != null ? item.secondsRemaining : item.timeRemaining;
  const currentBidPrice =
    item.currentBidPrice != null ? item.currentBidPrice : item.currentBid;
  const price =
    item.buyNowPrice ??
    currentBidPrice ??
    item.price ??
    null;
  return {
    ...item,
    itemId: id,
    imageUrl,
    secondsRemaining,
    currentBidPrice,
    price,
    itemWebUrl: resolveDirectItemUrl(item) || item.itemWebUrl || item.url,
  };
}

function identityToIndex(confidence) {
  const map = { high: 0.9, medium: 0.62, low: 0.35, insufficient: 0.2 };
  return map[confidence] ?? 0.25;
}

function marketConfidenceToEvidence(mc) {
  const n = Number(mc);
  if (!Number.isFinite(n)) return "insufficient";
  if (n >= 78) return "high";
  if (n >= 58) return "medium";
  if (n >= 38) return "low";
  return "insufficient";
}

export function hasVerifiedSoldPriceEvidence(item) {
  const stats = item?.marketStats;
  const mc = Number(item?.marketConfidence);
  if (!stats || !Number.isFinite(Number(stats.median))) return false;
  if (Number(stats.count) < 3) return false;
  if (mc < 55) return false;
  const low = Number(stats.low);
  const high = Number(stats.high);
  return Number.isFinite(low) && Number.isFinite(high) && high >= low;
}

function trustLevelLabel(evidence) {
  switch (evidence?.riskLevel) {
    case "low_risk":
      return "low risk";
    case "moderate_risk":
      return "moderate";
    case "high_risk":
      return "high risk";
    case "limited_evidence":
      return "limited evidence";
    default:
      return "unknown";
  }
}

/**
 * Map a live eBay / auction listing to DealIntelligence without inventing sold comps or savings.
 */
function enrichListingTrustFields(rawItem) {
  const normalized = normalizeBestMoveListing(rawItem) || rawItem;
  const base = normalizeListingForDealIntelligence(normalized) || normalized;
  if (base.serverRanked) return base;
  const trust = evaluateTrustScore(trustScoreInputFromListing(base));
  return {
    ...base,
    trustScore: base.trustScore ?? trust.trustScore,
    trustLevel: base.trustLevel ?? trust.trustLevel,
    safeToRecommend: base.safeToRecommend ?? trust.safeToRecommend,
    aiConfidence: base.aiConfidence ?? trust.aiConfidence,
  };
}

export function listingToDealIntelligence(rawItem, options = {}) {
  const enriched = options.skipEnrich
    ? normalizeListingForDealIntelligence(rawItem)
    : enrichListingTrustFields(rawItem);
  if (!enriched) return createEmptyDealIntelligence();

  const listingId = String(enriched.itemId ?? enriched.id ?? "");
  const title = String(enriched.title || "").trim();
  const currency = enriched.currency || "USD";
  const itemPrice = Number(
    enriched.buyNowPrice ?? enriched.currentBidPrice ?? enriched.price
  );
  const sourceUrl = resolveDirectItemUrl(enriched) || enriched.itemWebUrl || null;

  const productIdentity = matchProductIdentity(title);
  const sellerRaw = buildSellerTrustEvidence(enriched);
  const trustSummary = sellerTrustEvidenceSummary(sellerRaw);

  const shipping = Number(enriched.shippingCost);
  const shippingKnown = Number.isFinite(shipping);
  const totalCost = evaluateTotalCost({
    price: Number.isFinite(itemPrice) ? itemPrice : null,
    shippingCost: shippingKnown ? shipping : enriched.freeShipping || enriched.shippingFree ? 0 : undefined,
    feesStated: false,
  });

  const verifiedSold = hasVerifiedSoldPriceEvidence(enriched);
  const stats = enriched.marketStats;
  const limitations = [];
  let verifiedSoldRange = null;
  if (verifiedSold) {
    verifiedSoldRange = {
      low: Number(stats.low),
      high: Number(stats.high),
      currency,
      claimType: CLAIM_TYPES.VERIFIED_FACT,
    };
  } else {
    limitations.push("Verified sold-price evidence unavailable for this listing.");
  }

  let potentialSavings = null;
  let priceAdvantagePct = null;
  if (verifiedSold && Number.isFinite(itemPrice)) {
    const mid = (verifiedSoldRange.low + verifiedSoldRange.high) / 2;
    if (mid > 0) {
      priceAdvantagePct = (mid - itemPrice) / mid;
      if (priceAdvantagePct > 0) {
        potentialSavings = {
          amount: mid - itemPrice,
          pct: priceAdvantagePct * 100,
          claimType: CLAIM_TYPES.ESTIMATE,
          disclaimer: "Based on authorized comparable range midpoint — not guaranteed.",
        };
      }
    }
  }

  const evidenceConfidence = marketConfidenceToEvidence(enriched.marketConfidence);
  const trustIndex = Math.min(1, Math.max(0, (Number(enriched.trustScore) || 0) / 100));
  const secs = Number(enriched.secondsRemaining);
  const bids = Number(enriched.bidCount) || 0;
  const competitionScore = bids >= 8 ? 0.85 : bids >= 3 ? 0.55 : 0.25;

  const rarity = assessDealRarity({
    evidenceConfidence,
    hasVerifiedSold: verifiedSold,
    priceAdvantagePct,
    sellerTrustIndex: trustIndex,
    conditionScore: /new|brand new/i.test(String(enriched.condition || "")) ? 0.75 : 0.5,
    competitionScore,
    identityMatch: identityToIndex(productIdentity.confidence),
    claimedRetailInflation: /retail\s*\$|\bmsrp\b/i.test(title),
  });

  const availability =
    enriched.isAuction || enriched.isBuyNow === false
      ? Number.isFinite(secs)
        ? `Auction · ${Math.max(0, Math.floor(secs))}s remaining`
        : "Auction"
      : "Buy It Now";

  const scoutInsight = trustSummary || sellerRaw.final10Note || "Review seller evidence and total cost before you buy.";

  return createEmptyDealIntelligence({
    dataOrigin: DATA_ORIGINS.LIVE_LISTING_API,
    syntheticLabel: null,
    listing: {
      listingId,
      source: "ebay",
      sourceUrl,
      title,
      price: Number.isFinite(itemPrice) ? itemPrice : null,
      currency,
      condition: enriched.condition || null,
      availability,
      imageUrl: enriched.imageUrl || null,
      bidCount: bids,
      secondsRemaining: Number.isFinite(secs) ? secs : null,
      isAuction: Boolean(enriched.isAuction),
    },
    productIdentity: {
      ...productIdentity,
      claims: [],
    },
    totalCost,
    marketValues: {
      askingRange: null,
      verifiedSoldRange,
      observationDates: [],
      limitations,
      potentialSavings,
      marketValueEstimate:
        verifiedSold || Number(enriched.marketConfidence) >= 58
          ? {
              value: Number(enriched.marketValue) || null,
              claimType: verifiedSold ? CLAIM_TYPES.ESTIMATE : CLAIM_TYPES.UNKNOWN,
            }
          : null,
    },
    sellerEvidence: {
      trustLevel: trustLevelLabel(sellerRaw),
      warnings: [...(sellerRaw.materialConcerns || []), ...(sellerRaw.sellerConcerns || [])].slice(0, 4),
      positives: (sellerRaw.evidence || []).slice(0, 3),
      sources: [{ label: "eBay seller feedback", type: "marketplace" }],
      marketplaceUsername: sellerRaw.username,
    },
    evidenceConfidence,
    dataFreshness: { observedAt: new Date().toISOString(), ageLabel: "live_search" },
    rarity,
    riskScore: enriched.safeToRecommend ? 35 : 55,
    scoutInsight,
    recommendedVerification: [
      ...(verifiedSold ? [] : ["Compare recent sold listings on eBay before relying on savings."]),
      ...(totalCost.complete ? [] : ["Confirm shipping and import fees on the listing page."]),
    ],
    sources: sourceUrl ? [{ url: sourceUrl, label: "eBay listing", fetchedAt: new Date().toISOString() }] : [],
  });
}

export function alertAuctionToListing(auction) {
  if (!auction || typeof auction !== "object") return null;
  if (typeof auction === "string") return null;
  return normalizeListingForDealIntelligence({
    id: auction._id || auction.id,
    itemId: auction.itemId || auction.sourceId || auction._id,
    title: auction.title,
    image: auction.image || auction.imageUrl || auction.images?.[0],
    currentBid: auction.currentBid ?? auction.price,
    buyNowPrice: auction.buyNowPrice,
    url: auction.url || auction.itemUrl,
    itemWebUrl: auction.url,
    bidCount: auction.bidCount,
    timeRemaining: auction.timeRemaining ?? auction.secondsRemaining,
    marketValue: auction.marketValue,
    marketConfidence: auction.marketConfidence,
    condition: auction.condition,
    seller: auction.seller,
    isAuction: true,
  });
}