/**
 * eBay Money Back Guarantee — general purchase protection copy only.
 * Separate from Authenticity Guarantee. Never implies listing-specific coverage without API evidence.
 */

export const EBAY_MONEY_BACK_GUARANTEE_POLICY_URL =
  "https://www.ebay.com/help/policies/ebay-money-back-guarantee-policy?id=4210";

export const EBAY_MONEY_BACK_DISCLAIMER =
  "Eligibility, exclusions and deadlines apply. Verify coverage on eBay.";

export function listingLooksLikeEbay(item) {
  if (!item || typeof item !== "object") return false;
  const source = String(item.source || item.marketplace || "").toLowerCase();
  if (source && source !== "ebay") return false;
  const url = String(
    item.itemWebUrl || item.itemUrl || item.url || item.sourceUrl || item.source?.url || ""
  );
  if (url && /ebay\./i.test(url)) return true;
  if (source === "ebay") return true;
  const id = String(item.itemId || item.id || "");
  return /^v1\|/i.test(id);
}

/**
 * @returns {{ applicable: boolean, shortLabel: string|null, sectionTitle: string, summary: string, policyUrl: string, disclaimer: string, listingSpecificCoverage: boolean, coverageNote: string|null }}
 */
export function resolveMoneyBackGuarantee(item, { isSynthetic = false } = {}) {
  if (isSynthetic || item?.isSynthetic) {
    return inactive();
  }
  if (!listingLooksLikeEbay(item)) {
    return inactive();
  }
  const hasLink = Boolean(
    item.itemWebUrl || item.itemUrl || item.url || item.sourceUrl || item.source?.url
  );
  if (!hasLink) {
    return inactive();
  }

  return {
    applicable: true,
    shortLabel: "Money Back Guarantee",
    compactLabel: "MBG",
    sectionTitle: "eBay Money Back Guarantee",
    summary:
      "eBay's Money Back Guarantee is purchase protection: for many eligible transactions, buyers may be covered if an item doesn't arrive or doesn't match its description.",
    policyUrl: EBAY_MONEY_BACK_GUARANTEE_POLICY_URL,
    disclaimer: EBAY_MONEY_BACK_DISCLAIMER,
    listingSpecificCoverage: false,
    coverageNote:
      "Final10 does not receive reliable listing-level Money Back Guarantee confirmation from eBay. This is general policy information — not proof this listing is covered.",
    notAuthenticity:
      "This is not the Authenticity Guarantee program and does not verify an item's authenticity or resale profit.",
  };
}

function inactive() {
  return {
    applicable: false,
    shortLabel: null,
    compactLabel: null,
    sectionTitle: "eBay Money Back Guarantee",
    summary: "",
    policyUrl: EBAY_MONEY_BACK_GUARANTEE_POLICY_URL,
    disclaimer: EBAY_MONEY_BACK_DISCLAIMER,
    listingSpecificCoverage: false,
    coverageNote: null,
    notAuthenticity: null,
  };
}