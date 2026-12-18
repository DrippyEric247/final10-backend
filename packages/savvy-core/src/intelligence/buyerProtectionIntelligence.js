/**
 * Buyer-protection + counterfeit-risk intelligence (V1).
 * eBay API fields drive authentication status; Scout estimates risk from transparent evidence.
 */

export const AUTHENTICATION_STATUS = Object.freeze({
  CONFIRMED_ELIGIBLE: "CONFIRMED_ELIGIBLE",
  NOT_CONFIRMED: "NOT_CONFIRMED",
  NOT_ELIGIBLE: "NOT_ELIGIBLE",
});

export const BUYER_PROTECTION_VERTICALS = Object.freeze({
  SNEAKERS: "sneakers",
  LUXURY_FASHION: "luxury_fashion",
  HANDBAGS: "handbags",
  WATCHES: "watches",
  JEWELRY: "jewelry",
  COLLECTIBLES: "collectibles",
  OTHER: "other",
});

export const COUNTERFEIT_RISK_LEVEL = Object.freeze({
  NOT_APPLICABLE: "not_applicable",
  NOT_VERIFIED: "not_verified",
  ELEVATED: "elevated",
  HIGH_CONCERN: "high_concern",
});

export const BUYER_PROTECTION_FILTER_MODES = Object.freeze({
  PROTECTED_PICKS: "protected_picks",
  REVIEWED_OPPORTUNITIES: "reviewed_opportunities",
  ALL_LISTINGS: "all_listings",
});

const REPLICA_LANGUAGE =
  /\b(replica|counterfeit|fake(s)?|bootleg|unauthorized\s+authentic|ua\s+pairs?|1:1\s+copy|mirror\s+quality|rep\s+sneaker|not\s+authentic)\b/i;

const STYLE_CODE_RE = /\b([A-Z]{1,2}\d{3,4}-\d{3,4}|[A-Z]{2,4}\d{4,6})\b/gi;

const SNEAKER_SIGNAL =
  /\b(sneakers?|athletic shoes|jordan|nike|dunk|yeezy|air max|air force|travis scott|off-?white)\b/i;
const WATCH_SIGNAL = /\b(wristwatch(es)?|rolex|omega|cartier|tudor|breitling|patek|audemars)\b/i;
const BAG_SIGNAL = /\b(handbags?|purses?|louis vuitton|gucci|chanel|hermes|herm[eè]s|prada|dior|fendi)\b/i;
const JEWELRY_SIGNAL = /\b(jewelry|jewellery|necklace|bracelet|ring|earrings|pendant)\b/i;
const COLLECTIBLE_SIGNAL =
  /\b(trading cards?|ccg|tcg|sports cards?|pokemon|pok[eé]mon|graded|psa|bgs|cgc|sgc|memorabilia|coins?)\b/i;
const FASHION_SIGNAL = /\b(streetwear|designer|supreme|balenciaga|moncler|canada goose)\b/i;

function haystack(item) {
  const title = String(item?.title || "");
  const desc = String(item?.shortDescription || item?.description || "");
  const category = String(item?.primaryCategoryName || item?.categoryName || "");
  return `${title} ${desc} ${category}`.trim();
}

export function detectBuyerProtectionVertical(item) {
  const text = haystack(item);
  const category = String(item?.primaryCategoryName || item?.categoryName || "");
  if (SNEAKER_SIGNAL.test(text) || /athletic shoes/i.test(category)) return BUYER_PROTECTION_VERTICALS.SNEAKERS;
  if (WATCH_SIGNAL.test(text) || /wristwatch/i.test(category)) return BUYER_PROTECTION_VERTICALS.WATCHES;
  if (BAG_SIGNAL.test(text) || /handbags?/i.test(category)) return BUYER_PROTECTION_VERTICALS.HANDBAGS;
  if (JEWELRY_SIGNAL.test(text) || /jewelry|jewellery/i.test(category)) return BUYER_PROTECTION_VERTICALS.JEWELRY;
  if (COLLECTIBLE_SIGNAL.test(text) || /trading card|ccg/i.test(category)) {
    return BUYER_PROTECTION_VERTICALS.COLLECTIBLES;
  }
  if (FASHION_SIGNAL.test(text) || /clothing|fashion/i.test(category)) {
    return BUYER_PROTECTION_VERTICALS.LUXURY_FASHION;
  }
  return BUYER_PROTECTION_VERTICALS.OTHER;
}

export function isBuyerProtectionSensitiveVertical(vertical) {
  return vertical && vertical !== BUYER_PROTECTION_VERTICALS.OTHER;
}

export function mapEbayAuthenticationStatus(item) {
  const raw = String(item?.authenticityGuaranteeStatus || "").toLowerCase();
  if (raw === "eligible") return AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE;
  if (raw === "ineligible") return AUTHENTICATION_STATUS.NOT_ELIGIBLE;
  return AUTHENTICATION_STATUS.NOT_CONFIRMED;
}

export function extractEbayBrowseAuthenticationEvidence(item) {
  const source = item && typeof item === "object" ? item : {};
  const seller = source.seller && typeof source.seller === "object" ? source.seller : {};
  const programs = Array.isArray(source.qualifiedPrograms)
    ? source.qualifiedPrograms.map((p) => String(p).trim()).filter(Boolean)
    : null;
  const programUpper = programs ? programs.map((p) => p.toUpperCase()) : [];
  const addOnServices = Array.isArray(source.addOnServices)
    ? source.addOnServices.map((s) => (typeof s === "string" ? s : s?.name || s?.serviceName)).filter(Boolean)
    : null;

  return {
    qualifiedPrograms: programs,
    authenticityGuaranteeObjectPresent:
      source.authenticityGuarantee != null &&
      typeof source.authenticityGuarantee === "object" &&
      !Array.isArray(source.authenticityGuarantee),
    authenticityVerificationProgramListed: programUpper.includes("AUTHENTICITY_VERIFICATION"),
    ebayPlusProgramListed: programUpper.includes("EBAY_PLUS"),
    addOnServices,
    condition: source.condition ?? null,
    conditionId: source.conditionId ?? null,
    sellerUsername: seller.username ?? null,
    sellerFeedbackPercent: seller.feedbackPercentage ?? seller.positiveFeedbackPercentage ?? null,
    sellerFeedbackScore: seller.feedbackScore ?? null,
  };
}

function listingPrice(item) {
  const candidates = [item?.buyNowPrice, item?.currentBidPrice, item?.price, item?.currentBid];
  for (const c of candidates) {
    const n = Number(c);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function feedbackCount(item) {
  const n = Number(item?.sellerFeedbackCount ?? item?.sellerFeedbackScore);
  if (Number.isFinite(n)) return n;
  const s = item?.seller;
  if (s && typeof s === "object") {
    const nested = Number(s.feedbackScore ?? s.feedbackCount);
    if (Number.isFinite(nested)) return nested;
  }
  return null;
}

function feedbackPercent(item) {
  const n = Number(item?.sellerFeedbackPercent);
  if (Number.isFinite(n)) return n;
  const s = item?.seller;
  if (s && typeof s === "object") {
    const p = Number(
      String(s.feedbackPercentage ?? s.positiveFeedbackPercent ?? "").replace(/%/g, "")
    );
    if (Number.isFinite(p)) return p;
  }
  return null;
}

function extractStyleCodes(text) {
  const codes = [];
  const re = new RegExp(STYLE_CODE_RE.source, STYLE_CODE_RE.flags);
  let m;
  const src = String(text || "");
  while ((m = re.exec(src))) {
    codes.push(m[1].toUpperCase());
  }
  return [...new Set(codes)];
}

function assessSneakerStyleEvidence(title) {
  const codes = extractStyleCodes(title);
  if (codes.length > 1) {
    return {
      id: "style_code_conflict",
      weight: 28,
      label: "Multiple different style/SKU codes appear in the title.",
      source: "scout_title_parse",
    };
  }
  const modelHint = /\b(jordan\s+\d{1,2}|dunk\s+low|dunk\s+high|air\s+max\s+\d+|yeezy\s+\d+)\b/i.exec(title);
  if (modelHint && codes.length === 0 && /\b(nike|jordan|adidas)\b/i.test(title)) {
    return {
      id: "missing_style_code",
      weight: 12,
      label: "Popular sneaker model named without a visible Nike/Jordan style code.",
      source: "scout_title_parse",
    };
  }
  return null;
}

function marketComparable(item) {
  const market = Number(item?.marketValue);
  const confidence = String(item?.marketConfidence || "").toLowerCase();
  const count = Number(item?.marketStats?.count ?? item?.marketCompCount);
  const countOk = Number.isFinite(count) && count >= 3;
  const confOk = confidence === "high" || confidence === "medium";
  if (!Number.isFinite(market) || market <= 0 || !confOk || !countOk) {
    return { credible: false, market: null, ratio: null };
  }
  const price = listingPrice(item);
  if (price == null) return { credible: false, market, ratio: null };
  return { credible: true, market, ratio: price / market };
}

/**
 * Weighted evidence rows — never assert "counterfeit" without replica language.
 */
export function assessCounterfeitRisk(item, options = {}) {
  const vertical = options.vertical || detectBuyerProtectionVertical(item);
  const sensitive = isBuyerProtectionSensitiveVertical(vertical);
  const isSynthetic = Boolean(options.isSynthetic || item?.isSynthetic);
  const authStatus = mapEbayAuthenticationStatus(item);

  if (!sensitive || isSynthetic) {
    return {
      vertical,
      level: COUNTERFEIT_RISK_LEVEL.NOT_APPLICABLE,
      score: 0,
      headline: null,
      showFrontWarning: false,
      blockBestMove: false,
      blockProtectedPicks: false,
      evidence: [],
      summaryLabel: null,
    };
  }

  const evidence = [];
  const title = String(item?.title || "");
  const condition = String(item?.condition || "");

  if (REPLICA_LANGUAGE.test(haystack(item))) {
    evidence.push({
      id: "replica_language",
      weight: 100,
      label: "Listing text includes replica, counterfeit or unauthorized-authentic language.",
      source: "listing_text",
      definitive: true,
    });
  }

  const styleEvidence = vertical === BUYER_PROTECTION_VERTICALS.SNEAKERS ? assessSneakerStyleEvidence(title) : null;
  if (styleEvidence) evidence.push(styleEvidence);

  const market = marketComparable(item);
  if (market.credible && market.ratio != null && market.ratio < 0.35) {
    evidence.push({
      id: "price_below_comps",
      weight: 38,
      label: `Asking price is about ${Math.round(market.ratio * 100)}% of a ${item.marketConfidence}-confidence comparable range — unusually low for this model.`,
      source: "scout_market_comparison",
    });
  } else if (market.credible && market.ratio != null && market.ratio < 0.55) {
    evidence.push({
      id: "price_moderate_discount",
      weight: 10,
      label: `Price sits near ${Math.round(market.ratio * 100)}% of comparable sales — could be a deal or need extra verification.`,
      source: "scout_market_comparison",
    });
  }

  const fbCount = feedbackCount(item);
  const fbPct = feedbackPercent(item);
  if (fbCount == null && fbPct == null) {
    evidence.push({
      id: "seller_missing",
      weight: 18,
      label: "Seller feedback history not available in listing data.",
      source: "ebay_seller_fields",
    });
  } else {
    if (fbCount != null && fbCount < 10) {
      evidence.push({
        id: "seller_low_volume",
        weight: 22,
        label: `Seller shows only ${fbCount} feedback ratings.`,
        source: "ebay_seller_fields",
      });
    }
    if (fbPct != null && fbPct < 95) {
      evidence.push({
        id: "seller_feedback_percent",
        weight: 16,
        label: `Seller positive feedback is ${fbPct}%`,
        source: "ebay_seller_fields",
      });
    }
  }

  if (/brand new|new with box/i.test(condition) && /\b(pre-?owned|used|worn|vnds)\b/i.test(title)) {
    evidence.push({
      id: "condition_title_conflict",
      weight: 20,
      label: "Condition label and title describe different wear levels.",
      source: "scout_condition_check",
    });
  }

  if (authStatus === AUTHENTICATION_STATUS.NOT_CONFIRMED) {
    evidence.push({
      id: "authentication_not_confirmed",
      weight: 8,
      label: "eBay did not confirm Authenticity Guarantee eligibility on this listing payload.",
      source: "ebay_qualified_programs",
    });
  }

  if (authStatus === AUTHENTICATION_STATUS.NOT_ELIGIBLE) {
    evidence.push({
      id: "authentication_not_eligible",
      weight: 14,
      label: "eBay program list on this listing does not include Authenticity Guarantee.",
      source: "ebay_qualified_programs",
    });
  }

  const definitive = evidence.some((e) => e.definitive);
  const score = evidence.reduce((sum, e) => sum + (Number(e.weight) || 0), 0);

  let level = COUNTERFEIT_RISK_LEVEL.NOT_VERIFIED;
  let headline = "Authenticity not verified.";
  if (definitive) {
    level = COUNTERFEIT_RISK_LEVEL.HIGH_CONCERN;
    headline = "High concern: listing language suggests replica or unauthorized goods.";
  } else if (score >= 42) {
    level = COUNTERFEIT_RISK_LEVEL.ELEVATED;
    headline = "Elevated risk signals — verify on eBay before buying.";
  }

  const showFrontWarning = level === COUNTERFEIT_RISK_LEVEL.HIGH_CONCERN || level === COUNTERFEIT_RISK_LEVEL.ELEVATED;

  return {
    vertical,
    level,
    score,
    headline,
    showFrontWarning,
    blockBestMove: level === COUNTERFEIT_RISK_LEVEL.HIGH_CONCERN,
    blockProtectedPicks: authStatus !== AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE,
    evidence,
    summaryLabel: headline,
    authenticationStatus: authStatus,
  };
}

export function summarizeBuyerProtection(item, options = {}) {
  const ebayApi = extractEbayBrowseAuthenticationEvidence(item);
  const authenticationStatus = mapEbayAuthenticationStatus(item);
  const risk = assessCounterfeitRisk(item, options);
  return {
    authenticationStatus,
    ebayApi,
    risk,
    sensitiveVertical: risk.vertical,
  };
}

export function filterListingsByBuyerProtectionMode(items, mode, options = {}) {
  const list = Array.isArray(items) ? items : [];
  const m = mode || BUYER_PROTECTION_FILTER_MODES.REVIEWED_OPPORTUNITIES;

  if (m === BUYER_PROTECTION_FILTER_MODES.ALL_LISTINGS) {
    return { items: list, emptyReason: null };
  }

  const filtered = list.filter((item) => {
    const summary = item?.buyerProtection || summarizeBuyerProtection(item, options);
    const auth = summary.authenticationStatus || mapEbayAuthenticationStatus(item);
    const risk = summary.risk || assessCounterfeitRisk(item, options);

    if (m === BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS) {
      if (options.isSynthetic || item?.isSynthetic) return false;
      return auth === AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE;
    }

    if (risk.level === COUNTERFEIT_RISK_LEVEL.HIGH_CONCERN) {
      return false;
    }
    return true;
  });

  let emptyReason = null;
  if (list.length > 0 && filtered.length === 0) {
    if (m === BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS) {
      emptyReason =
        "No listings with confirmed eBay Authenticity Guarantee eligibility in this search. Try Reviewed Opportunities or All Listings.";
    } else {
      emptyReason = "No listings passed buyer-protection review for this mode. Try All Listings to see the full market.";
    }
  }

  return { items: filtered, emptyReason };
}

export function defaultBuyerProtectionModeForQuery(query, category) {
  const text = `${query || ""} ${category || ""}`.toLowerCase();
  if (/\b(sneaker|jordan|nike|dunk|yeezy|adidas)\b/.test(text)) {
    return BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS;
  }
  return BUYER_PROTECTION_FILTER_MODES.REVIEWED_OPPORTUNITIES;
}

export const BUYER_PROTECTION_FILTER_LABELS = Object.freeze({
  [BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS]: "Protected Picks",
  [BUYER_PROTECTION_FILTER_MODES.REVIEWED_OPPORTUNITIES]: "Reviewed Opportunities",
  [BUYER_PROTECTION_FILTER_MODES.ALL_LISTINGS]: "All Listings",
});