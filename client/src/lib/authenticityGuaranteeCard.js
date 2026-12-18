/**
 * Scout Card presentation for eBay authentication + counterfeit-risk intelligence.
 */

import {
  AUTHENTICATION_STATUS,
  assessCounterfeitRisk,
  COUNTERFEIT_RISK_LEVEL,
  isBuyerProtectionSensitiveVertical,
  mapEbayAuthenticationStatus,
  summarizeBuyerProtection,
} from "@savvy/core/intelligence";

export const AUTHENTICITY_CHECK_EXPLANATION =
  "Open the original eBay listing and look for the Authenticity Guarantee badge to verify eligibility before purchasing.";

export const AUTHENTICITY_CARD_STATES = Object.freeze({
  ELIGIBLE: "eligible",
  CHECK: "check",
  NOT_APPLICABLE: "not_applicable",
});

const AUTH_LABELS = {
  [AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE]: "eBay Authenticity Guarantee — Eligible",
  [AUTHENTICATION_STATUS.NOT_CONFIRMED]: "Authenticity Guarantee — Check on eBay",
  [AUTHENTICATION_STATUS.NOT_ELIGIBLE]: "Authenticity Guarantee — Check on eBay",
};

export function isAuthenticityApplicableListing(item) {
  const summary = summarizeBuyerProtection(item);
  return isBuyerProtectionSensitiveVertical(summary.risk?.vertical);
}

export function resolveScoutBuyerProtection(
  item,
  { isSynthetic = false, isAlertSnapshot = false, hasSourceListing = true } = {}
) {
  const alertSnapshot = isAlertSnapshot || Boolean(item?.isAlertSnapshot);
  const protection = summarizeBuyerProtection(item, { isSynthetic });
  const authStatus = mapEbayAuthenticationStatus(item);
  const risk = protection.risk;

  const confirmed =
    authStatus === AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE &&
    !isSynthetic &&
    !alertSnapshot &&
    hasSourceListing;

  let cardState = AUTHENTICITY_CARD_STATES.NOT_APPLICABLE;
  let shieldLabel = null;
  let shieldShort = null;

  if (!isBuyerProtectionSensitiveVertical(risk.vertical) || isSynthetic || !hasSourceListing) {
    cardState = AUTHENTICITY_CARD_STATES.NOT_APPLICABLE;
  } else if (confirmed) {
    cardState = AUTHENTICITY_CARD_STATES.ELIGIBLE;
    shieldLabel = AUTH_LABELS[AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE];
    shieldShort = "Protected";
  } else {
    cardState = AUTHENTICITY_CARD_STATES.CHECK;
    const checkStatus =
      alertSnapshot || authStatus === AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE
        ? AUTHENTICATION_STATUS.NOT_CONFIRMED
        : authStatus;
    shieldLabel = AUTH_LABELS[checkStatus] || AUTH_LABELS[AUTHENTICATION_STATUS.NOT_CONFIRMED];
    shieldShort =
      checkStatus === AUTHENTICATION_STATUS.NOT_ELIGIBLE ? "Not eligible on eBay" : "Check on eBay";
  }

  const riskWarning =
    risk.showFrontWarning && risk.headline
      ? {
          level: risk.level,
          label: risk.level === COUNTERFEIT_RISK_LEVEL.HIGH_CONCERN ? "Risk warning" : "Review risk",
          headline: risk.headline,
        }
      : null;

  return {
    authenticationStatus: authStatus,
    cardState,
    shieldLabel,
    shieldShort,
    risk,
    riskWarning,
    evidence: risk.evidence || [],
    ebayApi: protection.ebayApi,
    vertical: risk.vertical,
    protectionSummary: protection,
  };
}

/** @deprecated use resolveScoutBuyerProtection */
export function resolveCardAuthenticity(item, options = {}) {
  const row = resolveScoutBuyerProtection(item, options);
  if (row.cardState === AUTHENTICITY_CARD_STATES.ELIGIBLE) {
    return {
      state: row.cardState,
      label: row.shieldLabel,
      shortLabel: "Authenticity Guarantee",
      source: "ebay_listing_program",
    };
  }
  if (row.cardState === AUTHENTICITY_CARD_STATES.CHECK) {
    return {
      state: row.cardState,
      label: row.shieldLabel,
      shortLabel: row.shieldShort || "Authenticity: check eBay",
      source: "not_confirmed_by_listing_data",
    };
  }
  return { state: row.cardState, label: null, shortLabel: null, source: null };
}

export function assessListingCounterfeitRisk(item, options) {
  return assessCounterfeitRisk(item, options);
}