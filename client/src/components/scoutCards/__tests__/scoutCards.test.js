import { RARITY_COLORS } from "@savvy/core/intelligence";
import { PS5_CARD_INTELLIGENCE } from "../../../fixtures/scoutCardIntelligenceFixtures";

describe("Scout Cards fixtures", () => {
  test("PS5 fixture is synthetic and has rarity styling", () => {
    expect(PS5_CARD_INTELLIGENCE.dataOrigin).toBe("synthetic_fixture");
    const tier = PS5_CARD_INTELLIGENCE.rarity.tier;
    expect(RARITY_COLORS[tier]).toBeDefined();
  });

  test("watch-style incomplete cost flagged in fixture", () => {
    const { WATCH_CARD_INTELLIGENCE } = require("../../../fixtures/scoutCardIntelligenceFixtures");
    expect(WATCH_CARD_INTELLIGENCE.totalCost.complete).toBe(false);
    expect(WATCH_CARD_INTELLIGENCE.risks?.length).toBeGreaterThan(0);
  });
});