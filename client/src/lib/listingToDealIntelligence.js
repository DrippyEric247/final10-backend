/**
 * Listing-first DealIntelligence for Scout Cards V2.
 * Optional market DB enrichment: after operator validation, merge
 * `GET /api/savvy-market/entities/:id/deal-intelligence` (read-only, caps rarity when sold evidence is missing).
 */
import {
  createEmptyDealIntelligence,
  DATA_ORIGINS,
  CLAIM_TYPES,
  matchProductIdentity,
  evaluateTotalCost,
  assessDealRarity,
  isIntelligenceCapabilityPublic,
  progressiveIntelligenceLayers,
} from "@savvy/core/intelligence";
import { extractListingIdentity } from "@savvy/core/marketplaceIntelligence";
import { resolveListingImageUrl } from "./bestMoveListingValidation";
import { resolveScoutBuyerProtection } from "./authenticityGuaranteeCard";
import { resolveMoneyBackGuarantee } from "./ebayMoneyBackGuarantee";
import { summarizeBuyerProtection } from "@savvy/core/intelligence";
import { buildSellerTrustEvidence, sellerTrustEvidenceSummary } from "./sellerTrustEvidence";
import { evaluateTrustScore, trustScoreInputFromListing } from "./trustScoreEngine";

function textOrNull(raw) {
  if (raw == null) return null;
  const text = String(raw).replace(/\s+/g, " ").trim();
  return text || null;
}

function conditionLabel(raw) {
  if (typeof raw === "string") return textOrNull(raw);
  return textOrNull(raw?.conditionDisplayName || raw?.condition);
}

function numberOrNull(raw) {
  if ((typeof raw !== "string" && typeof raw !== "number") || String(raw).trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

function timestamp(raw) {
  if (raw == null || raw === "") return null;
  const time = new Date(raw).getTime();
  return Number.isFinite(time) ? time : null;
}

function ebayListingUrl(item, id) {
  const parsed = /^(?:v1\|(\d+)\|(\d+)|(\d+))$/.exec(String(id ?? ""));
  const legacyId = parsed?.[1] || parsed?.[3];
  const variant = parsed?.[2] !== "0" ? parsed?.[2] : null;
  for (const raw of [item.itemWebUrl, item.viewItemURL, item.viewItemUrl, item.listingUrl, item.itemUrl, item.url]) {
    try {
      const url = new URL(raw);
      if (url.protocol !== "https:" || url.username || url.password || url.port ||
          !/(^|\.)ebay\.(com|ca|co\.uk|com\.au|de|fr|it|es|ie|at|be|ch|nl)$/.test(url.hostname)) continue;
      const linkedId = /^\/itm\/(?:[^/]+\/)?(\d+)\/?$/.exec(url.pathname)?.[1];
      const linkedVariant = url.searchParams.get("var");
      if (linkedId && (!legacyId || linkedId === legacyId) &&
          (!variant || !linkedVariant || linkedVariant === variant)) return url.href;
    } catch {
      // No usable URL in this field.
    }
  }
  return legacyId ? `https://www.ebay.com/itm/${legacyId}${variant ? `?var=${variant}` : ""}` : null;
}

export function normalizeListingForDealIntelligence(item) {
  if (!item || typeof item !== "object") return null;
  const id = item.itemId ?? item.id ?? item.listingId;
  const isSynthetic = item.isSynthetic || String(id).startsWith("f10-mock");
  const imageUrl = resolveListingImageUrl(item) || null;
  const rawEnd = item.itemEndDate ?? item.endTime ?? item.endsAt;
  const endsAtMs = timestamp(rawEnd);
  const secondsRemaining = numberOrNull(item.secondsRemaining ?? item.timeRemaining);
  const currentBidPrice = numberOrNull(item.currentBidPrice ?? item.currentBid);
  const buyNowPrice = numberOrNull(item.buyNowPrice ?? item.buyItNowPrice);
  const isAuction = item.isAuction ?? (item.isBuyNow === false || item.buyingOptions?.includes("AUCTION") ||
    (buyNowPrice == null && (endsAtMs != null || secondsRemaining > 0)));
  const price = isAuction && currentBidPrice > 0
    ? currentBidPrice
    : buyNowPrice ?? numberOrNull(item.price) ?? currentBidPrice;
  return {
    ...item,
    itemId: id,
    imageUrl,
    isAuction,
    isSynthetic,
    endsAtMs,
    // The marketplace legacy shape uses zero when it has no end date.
    secondsRemaining: secondsRemaining > 0 ? secondsRemaining : null,
    currentBidPrice,
    price,
    itemWebUrl: isSynthetic ? null : ebayListingUrl(item, id),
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
  if (stats?.source !== "sold") return false;
  const mc = numberOrNull(item.marketConfidence ?? stats.confidence);
  const count = numberOrNull(stats.count);
  const median = numberOrNull(stats.median);
  const low = numberOrNull(stats.low ?? stats.min);
  const high = numberOrNull(stats.high ?? stats.max);
  return mc >= 55 && Number.isInteger(count) && count >= 3 &&
    low > 0 && high != null && median != null && low <= median && median <= high;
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
  const base = normalizeListingForDealIntelligence(rawItem);
  if (!base) return null;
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
  const itemPrice = enriched.price;
  const sourceUrl = enriched.itemWebUrl;

  const productIdentity = matchProductIdentity(title);
  const listingIdentity = extractListingIdentity({
    title,
    shortDescription: enriched.shortDescription || enriched.description,
    brand: enriched.brand,
    model: enriched.model,
    size: enriched.size,
    aspects: enriched.localizedAspects || enriched.aspects,
    condition: conditionLabel(enriched.condition),
    category: enriched.categoryPath || enriched.categoryName || enriched.primaryCategoryName || enriched.category,
  });
  const sellerRaw = buildSellerTrustEvidence(enriched);
  const trustSummary = sellerTrustEvidenceSummary(sellerRaw);

  const shipping = numberOrNull(enriched.shippingCost ?? enriched.shipping?.cost);
  const totalCost = evaluateTotalCost({
    price: Number.isFinite(itemPrice) ? itemPrice : null,
    shippingCost: shipping ?? (enriched.freeShipping || enriched.shippingFree ? 0 : undefined),
    feesStated: false,
  });

  const verifiedSold = !enriched.isSynthetic && hasVerifiedSoldPriceEvidence(enriched);
  const stats = enriched.marketStats;
  const limitations = [];
  let verifiedSoldRange = null;
  if (verifiedSold) {
    verifiedSoldRange = {
      low: Number(stats.low ?? stats.min),
      high: Number(stats.high ?? stats.max),
      currency,
      claimType: CLAIM_TYPES.VERIFIED_FACT,
    };
  } else {
    limitations.push("Verified sold-price evidence unavailable for this listing.");
  }

  const soldComparableCount = verifiedSold ? Number(stats?.count) || 2 : 0;
  const rolloutEvidence = {
    verifiedSoldSamples: soldComparableCount,
    hasVerifiedMarketValue: verifiedSold,
  };

  if (verifiedSoldRange && !isIntelligenceCapabilityPublic("verified_market_value", rolloutEvidence)) {
    verifiedSoldRange = null;
    limitations.push("Verified market value is withheld until Savvy Scout network validation completes.");
  }

  let potentialSavings = null;
  let priceAdvantagePct = null;
  if (
    verifiedSold &&
    verifiedSoldRange &&
    Number.isFinite(itemPrice) &&
    isIntelligenceCapabilityPublic("evidence_savings", rolloutEvidence)
  ) {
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
  const secs = enriched.endsAtMs != null
    ? Math.max(0, Math.ceil((enriched.endsAtMs - Date.now()) / 1000))
    : enriched.secondsRemaining;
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

  const availability = enriched.isAuction ? "Auction" : "Buy It Now";
  const observedMs = timestamp(enriched.observedAt ?? enriched.fetchedAt);
  const observedAt = observedMs == null ? null : new Date(observedMs).toISOString();

  const scoutInsight = trustSummary || sellerRaw.final10Note || "Review seller evidence and total cost before you buy.";

  return createEmptyDealIntelligence({
    dataOrigin: enriched.isSynthetic ? DATA_ORIGINS.SYNTHETIC_FIXTURE : DATA_ORIGINS.LIVE_LISTING_API,
    syntheticLabel: null,
    listing: {
      listingId,
      source: "ebay",
      sourceUrl,
      title,
      price: Number.isFinite(itemPrice) ? itemPrice : null,
      currency,
      condition: conditionLabel(enriched.condition),
      availability,
      shortDescription: textOrNull(enriched.shortDescription || enriched.description),
      aspects: enriched.localizedAspects || enriched.aspects || null,
      size: typeof enriched.size === "number" || typeof enriched.size === "string"
        ? textOrNull(enriched.size)
        : listingIdentity.sizeAmbiguous
          ? null
          : listingIdentity.size,
      sizeSource: listingIdentity.sizeSource,
      sizeAmbiguous: Boolean(listingIdentity.sizeAmbiguous),
      sizeReason: listingIdentity.sizeReason,
      category: textOrNull(enriched.categoryPath || enriched.categoryName || enriched.primaryCategoryName || enriched.category) || listingIdentity.category,
      brand: listingIdentity.brand || textOrNull(enriched.brand),
      model: listingIdentity.model || textOrNull(enriched.model),
      shippingSummary: textOrNull(enriched.shippingSummary),
      shippingCost: shipping,
      freeShipping: Boolean(enriched.freeShipping || enriched.shippingFree || shipping === 0),
      imageUrl: enriched.imageUrl || null,
      bidCount: bids,
      endsAtMs: enriched.endsAtMs,
      secondsRemaining: Number.isFinite(secs) ? secs : null,
      isAuction: Boolean(enriched.isAuction),
      isAlertSnapshot: Boolean(enriched.isAlertSnapshot),
      isCurrentBid: Boolean(enriched.isAuction && enriched.currentBidPrice > 0),
    },
    productIdentity: {
      ...productIdentity,
      brand: productIdentity.brand || listingIdentity.brand || textOrNull(enriched.brand),
      model: productIdentity.model || listingIdentity.model || textOrNull(enriched.model),
      brandSource: productIdentity.brand ? "listing_title" : listingIdentity.brandSource,
      modelSource: productIdentity.model ? "listing_title" : listingIdentity.modelSource,
      claims: [],
    },
    totalCost,
    marketValues: {
      askingRange: null,
      verifiedSoldRange,
      observationDates: [],
      limitations,
      potentialSavings,
      soldComparableCount: verifiedSold ? Number(stats.count) : null,
      marketValueEstimate:
        isIntelligenceCapabilityPublic("verified_market_value", rolloutEvidence) &&
        (verifiedSold || Number(enriched.marketConfidence) >= 58)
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
    dataFreshness: { observedAt, ageLabel: "unknown" },
    rarity,
    riskScore: enriched.safeToRecommend ? 35 : 55,
    scoutInsight,
    authenticity: resolveScoutBuyerProtection(enriched, {
      isSynthetic: Boolean(enriched.isSynthetic),
      isAlertSnapshot: Boolean(enriched.isAlertSnapshot),
      hasSourceListing: Boolean(sourceUrl),
    }),
    buyerProtection: summarizeBuyerProtection(enriched, {
      isSynthetic: Boolean(enriched.isSynthetic),
    }),
    moneyBackGuarantee: resolveMoneyBackGuarantee(
      { ...enriched, itemWebUrl: sourceUrl },
      { isSynthetic: Boolean(enriched.isSynthetic) }
    ),
    recommendedVerification: [
      ...(verifiedSold ? [] : ["Compare recent sold listings on eBay before relying on savings."]),
      ...(totalCost.complete ? [] : ["Confirm shipping and import fees on the listing page."]),
    ],
    sources: sourceUrl ? [{ url: sourceUrl, label: "eBay listing", fetchedAt: observedAt }] : [],
    progressiveRollout: progressiveIntelligenceLayers({
      marketValues: { verifiedSoldRange },
    }),
  });
}

/** Stored alert matches only expose a stale `timeRemaining` snapshot, so countdowns require a real end time. */
export function alertAuctionToListing(auction) {
  if (!auction || typeof auction !== "object" || !auction.title) return null;
  const platform = auction.source?.platform ?? auction.source;
  if (platform && String(platform).toLowerCase() !== "ebay") return null;
  const listing = normalizeListingForDealIntelligence({
    id: auction._id || auction.id,
    itemId: auction.itemId || auction.source?.externalId || auction.sourceId || auction._id,
    title: auction.title,
    image: auction.image || auction.imageUrl || auction.images?.[0]?.url || auction.images?.[0],
    currentBid: auction.currentBid ?? auction.price,
    buyNowPrice: auction.buyNowPrice,
    itemWebUrl: auction.source?.url || auction.url || auction.itemUrl,
    bidCount: auction.bidCount,
    itemEndDate: auction.endTime ?? auction.endsAt,
    marketValue: auction.marketValue,
    marketConfidence: auction.marketConfidence,
    condition: auction.condition,
    seller: auction.seller,
    primaryCategoryName: auction.primaryCategoryName ?? auction.category,
    isAlertSnapshot: true,
    isAuction: true,
  });
  return listing.itemWebUrl ? listing : null;
}