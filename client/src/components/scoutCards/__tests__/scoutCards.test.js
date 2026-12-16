import { RARITY_COLORS } from "@savvy/core/intelligence";
import { render, screen } from "@testing-library/react";
import ScoutDealCard from "../ScoutDealCard";
import {
  PS5_CARD_INTELLIGENCE,
  WATCH_CARD_INTELLIGENCE,
} from "../../../fixtures/scoutCardIntelligenceFixtures";
import { listingToDealIntelligence } from "../../../lib/listingToDealIntelligence";

describe("Scout Cards fixtures", () => {
  test("PS5 fixture is synthetic and has rarity styling", () => {
    expect(PS5_CARD_INTELLIGENCE.dataOrigin).toBe("synthetic_fixture");
    const tier = PS5_CARD_INTELLIGENCE.rarity.tier;
    expect(RARITY_COLORS[tier]).toBeDefined();
  });

  test("watch-style incomplete cost flagged in fixture", () => {
    expect(WATCH_CARD_INTELLIGENCE.totalCost.complete).toBe(false);
    expect(WATCH_CARD_INTELLIGENCE.risks?.length).toBeGreaterThan(0);
  });

  test("live listing card shows eBay mark and disclosure", () => {
    const intel = listingToDealIntelligence({
      itemId: "live-1",
      title: "Nike Dunk Low",
      price: 120,
      itemWebUrl: "https://www.ebay.com/itm/live-1",
      trustScore: 65,
    });
    render(<ScoutDealCard intelligence={intel} liveListing />);
    expect(screen.getByLabelText(/eBay marketplace/i)).toBeTruthy();
    expect(screen.getByText(/Live eBay listing/i)).toBeTruthy();
  });
});