import React from "react";
import { act, render, screen, fireEvent } from "@testing-library/react";
import SavvyWalletBubble, { DESKTOP_IDLE_MS } from "../SavvyWalletBubble";
import { WALLET_AWARD_EVENT } from "../../../lib/pointsEngine";

jest.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
jest.mock("../../../store/savvyStore", () => ({
  useSavvyPoints: () => ({ displaySavvy: 1200, multiplier: 1, streak: 3, recentFeed: [], savvyPoints: 1200 }),
}));
jest.mock("../../../hooks/useMediaQuery", () => ({ useMediaQuery: () => false }));
jest.mock("../../../hooks/useActiveBoosts", () => ({ useActiveBoosts: () => [] }));
jest.mock("../../inventory/ActiveBoostsBar", () => () => null);
jest.mock("../SavvyMultiplierBreakdown", () => () => null);
jest.mock("../../../lib/savvyWalletSound", () => ({
  ...jest.requireActual("../../../lib/savvyWalletSound"),
  playSavvyWalletSound: jest.fn(),
  playUiClick: jest.fn(),
}));

describe("SavvyWalletBubble desktop balance panel", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test("collapses to the balance pill after 15 seconds and reopens on a new award", () => {
    expect(DESKTOP_IDLE_MS).toBe(15000);
    render(<SavvyWalletBubble />);
    expect(screen.getByText("Savvy Wallet")).toBeTruthy();

    act(() => { jest.advanceTimersByTime(DESKTOP_IDLE_MS - 100); });
    expect(screen.getByText("Savvy Wallet")).toBeTruthy();

    act(() => { jest.advanceTimersByTime(200); });
    expect(screen.queryByText("Savvy Wallet")).toBeNull();
    expect(screen.getByRole("button", { name: /Savvy Wallet: 1,200 points/ })).toBeTruthy();

    act(() => {
      window.dispatchEvent(new CustomEvent(WALLET_AWARD_EVENT, { detail: { amount: 5, mirrorOnly: true } }));
    });
    expect(screen.getByText("Savvy Wallet")).toBeTruthy();
    act(() => { jest.advanceTimersByTime(DESKTOP_IDLE_MS + 100); });
    expect(screen.queryByText("Savvy Wallet")).toBeNull();
  });

  test("stays open while hovered", () => {
    const { container } = render(<SavvyWalletBubble />);
    fireEvent.mouseEnter(container.querySelector("#savvy-wallet-root"));
    act(() => { jest.advanceTimersByTime(DESKTOP_IDLE_MS * 2); });
    expect(screen.getByText("Savvy Wallet")).toBeTruthy();
    fireEvent.mouseLeave(container.querySelector("#savvy-wallet-root"));
    act(() => { jest.advanceTimersByTime(DESKTOP_IDLE_MS + 100); });
    expect(screen.queryByText("Savvy Wallet")).toBeNull();
  });
});
