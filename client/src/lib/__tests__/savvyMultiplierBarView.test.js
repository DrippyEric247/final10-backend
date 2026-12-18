import {
  savvyMultiplierBarView,
  SAVVY_MULTIPLIER_BAR_FLOOR,
} from "../savvyMultiplierBarView";

describe("savvy multiplier bar view", () => {
  test("fills proportionally between the configured floor and core cap", () => {
    const row = savvyMultiplierBarView({ effectiveMultiplier: 1.4, coreMultiplierCap: 3 });
    expect(row.multiplierLabel).toBe("1.40x");
    expect(row.minLabel).toBe(`${SAVVY_MULTIPLIER_BAR_FLOOR.toFixed(2)}x`);
    expect(row.maxLabel).toBe("3.00x");
    expect(row.fill).toBeCloseTo(0.2, 5);
    expect(row.exceedsNormal).toBe(false);
  });

  test("keeps the true multiplier label when specials push above the normal cap", () => {
    const row = savvyMultiplierBarView({ effectiveMultiplier: 4.5, coreMultiplierCap: 3 });
    expect(row.multiplierLabel).toBe("4.50x");
    expect(row.fill).toBe(1);
    expect(row.exceedsNormal).toBe(true);
  });
});