/**
 * Display math for the universal bar — mirrors server savvyMultiplierConfig floors/caps.
 * Economy and payout stacking remain server-side only.
 */

/** @see server/config/savvyMultiplierConfig.js POWER_EARNINGS_FLOOR */
export const SAVVY_MULTIPLIER_BAR_FLOOR = 1;

/** @see server/config/savvyMultiplierConfig.js CORE_MULTIPLIER_CAP default */
export const SAVVY_MULTIPLIER_BAR_DEFAULT_CAP = 3;

export function formatSavvyMultiplierLabel(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return "1.00x";
  return `${n.toFixed(2)}x`;
}

/**
 * @param {{ effectiveMultiplier?: number, coreMultiplierCap?: number }} mult
 */
export function savvyMultiplierBarView(mult) {
  const effective = Math.max(SAVVY_MULTIPLIER_BAR_FLOOR, Number(mult?.effectiveMultiplier) || 1);
  const maxNormal = Math.max(
    SAVVY_MULTIPLIER_BAR_FLOOR + 0.01,
    Number(mult?.coreMultiplierCap) || SAVVY_MULTIPLIER_BAR_DEFAULT_CAP
  );
  const span = maxNormal - SAVVY_MULTIPLIER_BAR_FLOOR;
  const exceedsNormal = effective > maxNormal + 0.0005;
  const fill = exceedsNormal
    ? 1
    : Math.max(0, Math.min(1, (effective - SAVVY_MULTIPLIER_BAR_FLOOR) / span));

  return {
    effective,
    minLabel: formatSavvyMultiplierLabel(SAVVY_MULTIPLIER_BAR_FLOOR),
    maxLabel: formatSavvyMultiplierLabel(maxNormal),
    multiplierLabel: formatSavvyMultiplierLabel(effective),
    fill,
    exceedsNormal,
    maxNormal,
  };
}