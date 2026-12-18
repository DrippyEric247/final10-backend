import {
  AUTHENTICATION_STATUS,
  assessCounterfeitRisk,
  BUYER_PROTECTION_FILTER_MODES,
  COUNTERFEIT_RISK_LEVEL,
  filterListingsByBuyerProtectionMode,
  mapEbayAuthenticationStatus,
} from "@savvy/core/intelligence";
import { scoreBestMoveListing } from "../bestMoveSelection";

describe("buyer protection intelligence V1", () => {
  test("confirmed eligible listing maps from eBay status", () => {
    expect(mapEbayAuthenticationStatus({ authenticityGuaranteeStatus: "eligible" })).toBe(
      AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE
    );
  });

  test("missing authentication data stays NOT_CONFIRMED, not ineligible", () => {
    expect(mapEbayAuthenticationStatus({})).toBe(AUTHENTICATION_STATUS.NOT_CONFIRMED);
    expect(mapEbayAuthenticationStatus({ authenticityGuaranteeStatus: "unknown" })).toBe(
      AUTHENTICATION_STATUS.NOT_CONFIRMED
    );
  });

  test("explicitly ineligible when program list excludes Authenticity Guarantee", () => {
    expect(mapEbayAuthenticationStatus({ authenticityGuaranteeStatus: "ineligible" })).toBe(
      AUTHENTICATION_STATUS.NOT_ELIGIBLE
    );
  });

  test("unusually low asking price adds Scout estimate evidence", () => {
    const risk = assessCounterfeitRisk({
      title: "Air Jordan 1 Retro High OG DQ8426-001",
      price: 89,
      marketValue: 320,
      marketConfidence: "high",
      marketStats: { count: 12 },
      authenticityGuaranteeStatus: "unknown",
    });
    expect(risk.evidence.some((e) => e.id === "price_below_comps")).toBe(true);
    expect(risk.headline).toMatch(/Elevated|Authenticity not verified/);
    expect(risk.headline).not.toMatch(/counterfeit/i);
  });

  test("legitimate low-priced listing with confirmed AG stays lower risk", () => {
    const risk = assessCounterfeitRisk({
      title: "Nike Dunk Low DD1391-100",
      price: 95,
      marketValue: 140,
      marketConfidence: "high",
      marketStats: { count: 8 },
      authenticityGuaranteeStatus: "eligible",
      sellerFeedbackCount: 2400,
      sellerFeedbackPercent: 99.8,
    });
    expect(risk.level).not.toBe(COUNTERFEIT_RISK_LEVEL.HIGH_CONCERN);
    expect(mapEbayAuthenticationStatus({ authenticityGuaranteeStatus: "eligible" })).toBe(
      AUTHENTICATION_STATUS.CONFIRMED_ELIGIBLE
    );
  });

  test("missing seller evidence on sensitive vertical", () => {
    const risk = assessCounterfeitRisk({ title: "Jordan 4 Retro", price: 180 });
    expect(risk.evidence.some((e) => e.id === "seller_missing")).toBe(true);
    expect(risk.headline).toBe("Authenticity not verified.");
  });

  test("incorrect model style code conflict", () => {
    const risk = assessCounterfeitRisk({
      title: "Jordan 1 Dunk Low DQ8426-001 CV7580-100",
      price: 120,
    });
    expect(risk.evidence.some((e) => e.id === "style_code_conflict")).toBe(true);
  });

  test("replica language is high concern but does not use counterfeit label in headline", () => {
    const risk = assessCounterfeitRisk({ title: "UA replica Jordan 1 unauthorized authentic" });
    expect(risk.level).toBe(COUNTERFEIT_RISK_LEVEL.HIGH_CONCERN);
    expect(risk.headline).toMatch(/replica|unauthorized/i);
    expect(risk.headline).not.toMatch(/^Counterfeit/i);
  });

  test("protected picks filter keeps only confirmed eligible listings", () => {
    const items = [
      { itemId: "1", authenticityGuaranteeStatus: "eligible", title: "Jordan 1" },
      { itemId: "2", authenticityGuaranteeStatus: "unknown", title: "Jordan 3" },
    ];
    const { items: kept } = filterListingsByBuyerProtectionMode(
      items,
      BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS
    );
    expect(kept.map((x) => x.itemId)).toEqual(["1"]);
  });

  test("protected picks empty-result message", () => {
    const { emptyReason } = filterListingsByBuyerProtectionMode(
      [{ itemId: "2", authenticityGuaranteeStatus: "unknown", title: "Jordan 3" }],
      BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS
    );
    expect(emptyReason).toMatch(/No listings with confirmed/);
  });

  test("high-risk listing cannot score as genuine Best Move on sneakers", () => {
    const row = scoreBestMoveListing({
      itemId: "x",
      title: "UA replica Jordan 4 unauthorized",
      price: 90,
      buyNowPrice: 90,
      isBuyNow: true,
      marketValue: 280,
      marketConfidence: "high",
      marketStats: { count: 10 },
      trustScore: 88,
      safeToRecommend: true,
      trustLevel: "high",
      sellerFeedbackCount: 500,
      sellerFeedbackPercent: 99,
      condition: "New with box",
      imageUrl: "https://example.com/x.jpg",
      itemWebUrl: "https://www.ebay.com/itm/x",
    }, { query: "jordan 4", category: "sneakers" });
    expect(row.genuine).toBe(false);
    expect(row.risky).toBe(true);
  });
});