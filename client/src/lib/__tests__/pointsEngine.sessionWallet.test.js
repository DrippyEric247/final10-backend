import { awardPoints, getWalletSnapshot } from "../pointsEngine";

test("client session awards cannot mint or persist a fake wallet balance", () => {
  window.localStorage.clear();
  const before = getWalletSnapshot();
  const result = awardPoints("save_item", 12);
  const after = getWalletSnapshot();
  expect(result.visualOnly).toBe(true);
  expect(result.awarded).toBe(0);
  expect(after.lifetimeClientAwarded).toBe(before.lifetimeClientAwarded || 0);
});
