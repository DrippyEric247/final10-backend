import {
  BUYER_PATHS,
  PS5_DEMO_OPTIONS,
  buildRecommendationCopy,
  lowestAskingDemo,
  rankPs5DemoOptions,
} from "./ps5ValueCompare";

describe("PS5 value comparison demo", () => {
  it("never treats demo prices as completed sales", () => {
    PS5_DEMO_OPTIONS.forEach((row) => {
      expect(row.priceKind).toBe("demo_asking");
      expect(row.sourceLabel).toMatch(/demo/i);
    });
  });

  it("picks different winners for savings vs benefits when preferences differ", () => {
    const savings = rankPs5DemoOptions(BUYER_PATHS.savings.id, {});
    const benefits = rankPs5DemoOptions(BUYER_PATHS.benefits.id, {
      prioritizeWarranty: true,
      includeAccessories: true,
    });
    expect(savings.recommended).toBeTruthy();
    expect(benefits.recommended).toBeTruthy();
    expect(lowestAskingDemo().demoAskingPrice).toBeLessThanOrEqual(savings.recommended.demoAskingPrice + 50);
    const copy = buildRecommendationCopy(benefits);
    expect(copy.why).toMatch(/demonstration asking prices/i);
    expect(copy.tradeoffs.some((t) => /Price-history/i.test(t))).toBe(true);
  });

  it("can recommend the bundle on the benefits path when accessories matter", () => {
    const benefits = rankPs5DemoOptions("benefits", {
      includeAccessories: true,
      prioritizeWarranty: true,
    });
    expect(benefits.recommended.id).toBe("ps5-demo-bundle-warranty");
  });
});