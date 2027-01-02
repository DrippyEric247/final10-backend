import React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import ContractsHost from "../ContractsHost";
import SavvyWalletBubble from "../../wallet/SavvyWalletBubble";
import { openContractsHub } from "../../../lib/contractsBus";

jest.mock("../../../context/AuthContext", () => ({
  useAuth: () => ({ user: { id: "u1" } }),
}));
jest.mock("../../../hooks/useContracts", () => () => ({
  loading: false,
  summary: { activeCount: 1, completedToday: 0, savvyEarnedToday: 0, contractStreak: 1, claimableCount: 0 },
  appContracts: [],
  universeContracts: [],
  completedRecent: [],
  claimableCount: 0,
  claimingId: null,
  claim: jest.fn(),
  reload: jest.fn(),
}));
jest.mock("../../../lib/useAppConfig", () => ({ useAppConfig: () => ({ cfg: { savvyCashbackPreview: false } }) }));
jest.mock("../../../store/savvyStore", () => ({
  useSavvyPoints: () => ({
    displaySavvy: 1200,
    multiplier: 1,
    multiplierDetails: { coreMultiplier: 1, effectiveMultiplier: 1, specialMultipliers: [] },
    coreMultiplierCap: 3,
    refreshMultiplier: jest.fn(),
    streak: 1,
    recentFeed: [],
    savvyPoints: 1200,
    lifetimeEarned: 1200,
  }),
}));
jest.mock("../../../hooks/useMediaQuery", () => ({ useMediaQuery: () => false }));
jest.mock("../../../hooks/useActiveBoosts", () => ({ useActiveBoosts: () => [] }));
jest.mock("../../inventory/ActiveBoostsBar", () => () => null);
jest.mock("../../../lib/savvyWalletSound", () => ({
  playSavvyWalletSound: jest.fn(),
  playUiClick: jest.fn(),
}));
jest.mock("../../../lib/pointsEngine", () => ({
  WALLET_AWARD_EVENT: "f10:wallet-award",
  getWalletSnapshot: () => ({ biggestTodayAmount: 0, totalSavedEstimate: 0, projectedMonthlySavings: 0 }),
  setSoundMuted: jest.fn(),
  isSoundMuted: () => false,
}));

beforeEach(() => {
  document.body.style.overflow = "";
  window.history.replaceState({}, "", "/");
});

test("wallet Contracts opens the hub and Close Contracts restores overflow without a leftover dialog", async () => {
  render(
    <>
      <SavvyWalletBubble />
      <ContractsHost />
    </>
  );

  expect(screen.queryByRole("button", { name: "Open Contracts" })).toBeNull();
  fireEvent.click(screen.getByRole("button", { name: "Minimize Savvy Wallet" }));
  fireEvent.click(screen.getByRole("button", { name: "Expand Savvy Wallet" }));
  fireEvent.click(screen.getByRole("button", { name: "Contracts" }));

  expect(await screen.findByRole("dialog", { name: "Contracts" })).toBeTruthy();
  expect(document.body.style.overflow).toBe("hidden");
  fireEvent.click(document.querySelector(".f10-contracts-hub__close"));

  await waitFor(() => {
    expect(screen.queryByRole("dialog", { name: "Contracts" })).toBeNull();
  });
  expect(document.body.style.overflow).toBe("");
  expect(screen.getByRole("button", { name: "Minimize Savvy Wallet" })).toBeTruthy();
});

test("Escape closes Contracts and does not leave a stuck backdrop", async () => {
  render(<ContractsHost />);
  openContractsHub({ source: "wallet_panel" });
  expect(await screen.findByRole("dialog", { name: "Contracts" })).toBeTruthy();
  const { act } = require("@testing-library/react");
  act(() => {
    window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
  });
  await waitFor(() => {
    expect(screen.queryByRole("dialog", { name: "Contracts" })).toBeNull();
  });
  expect(document.querySelector(".f10-contracts-hub")).toBeNull();
  expect(document.body.style.overflow).toBe("");
});
