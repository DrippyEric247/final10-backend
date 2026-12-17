import {
  EBAY_MONEY_BACK_DISCLAIMER,
  EBAY_MONEY_BACK_GUARANTEE_POLICY_URL,
  listingLooksLikeEbay,
  resolveMoneyBackGuarantee,
} from "../ebayMoneyBackGuarantee";
import { listingToDealIntelligence } from "../listingToDealIntelligence";
import { PS5_CARD_INTELLIGENCE, WATCH_CARD_INTELLIGENCE } from "../../fixtures/scoutCardIntelligenceFixtures";

describe("ebayMoneyBackGuarantee", () => {
  test("genuine eBay listing with URL is applicable", () => {
    const mbg = resolveMoneyBackGuarantee({
      itemId: "v1|1|0",
      title: "Nike Dunk",
      itemWebUrl: "https://www.ebay.com/itm/1",
      source: "ebay",
    });
    expect(mbg.applicable).toBe(true);
    expect(mbg.shortLabel).toBe("Money Back Guarantee");
    expect(mbg.listingSpecificCoverage).toBe(false);
    expect(mbg.disclaimer).toBe(EBAY_MONEY_BACK_DISCLAIMER);
    expect(mbg.policyUrl).toBe(EBAY_MONEY_BACK_GUARANTEE_POLICY_URL);
    expect(mbg.coverageNote).toMatch(/does not receive reliable listing-level/);
  });

  test("synthetic and non-eBay listings are not applicable", () => {
    expect(resolveMoneyBackGuarantee({ isSynthetic: true, itemWebUrl: "https://www.ebay.com/itm/1" }).applicable).toBe(
      false
    );
    expect(
      resolveMoneyBackGuarantee({ title: "PS5", itemWebUrl: "https://example.com/x" }).applicable
    ).toBe(false);
    expect(listingLooksLikeEbay({ itemId: "f10-mock-1" })).toBe(false);
  });

  test("missing URL does not imply coverage", () => {
    expect(resolveMoneyBackGuarantee({ source: "ebay", title: "Watch" }).applicable).toBe(false);
  });

  test("listing intelligence attaches MBG without changing rarity vs auth", () => {
    const live = listingToDealIntelligence({
      itemId: "99",
      title: "Air Jordan 4",
      price: 200,
      itemWebUrl: "https://www.ebay.com/itm/99",
      authenticityGuaranteeStatus: "unknown",
    });
    expect(live.moneyBackGuarantee.applicable).toBe(true);
    expect(live.authenticity.cardState || live.authenticity.state).not.toBe("eligible");
    const eligible = listingToDealIntelligence({
      itemId: "100",
      title: "Air Jordan 4",
      price: 200,
      itemWebUrl: "https://www.ebay.com/itm/100",
      authenticityGuaranteeStatus: "eligible",
    });
    expect(eligible.rarity.tier).toBe(live.rarity.tier);
    expect(eligible.riskScore).toBe(live.riskScore);
  });

  test("demo fixtures omit Money Back Guarantee", () => {
    expect(PS5_CARD_INTELLIGENCE.moneyBackGuarantee).toBeUndefined();
    expect(WATCH_CARD_INTELLIGENCE.moneyBackGuarantee).toBeUndefined();
    expect(
      listingToDealIntelligence({
        itemId: "f10-mock-ps5",
        title: "PS5",
        isSynthetic: true,
        itemWebUrl: "https://www.ebay.com/itm/x",
      }).moneyBackGuarantee.applicable
    ).toBe(false);
  });
});