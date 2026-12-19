import React from "react";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SavvyWalletBubble, { DESKTOP_IDLE_MS } from "../SavvyWalletBubble";
import UniversalBoostProgressBar from "../../UniversalBoostProgressBar";
import { WALLET_AWARD_EVENT } from "../../../lib/pointsEngine";

let mockMobile = false;
let mockMultiplier = 1;
const mockRefreshMultiplier = jest.fn();
jest.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ user: { id: "u1" } }) }));
jest.mock("../../../store/savvyStore", () => ({
  useSavvyPoints: () => ({
    displaySavvy: 1200,
    multiplier: mockMultiplier,
    multiplierDetails: {
      coreMultiplier: 1.15,
      effectiveMultiplier: mockMultiplier,
      specialMultipliers: [{ type: "global_event", label: "Test Boost" }],
    },
    coreMultiplierCap: 3,
    refreshMultiplier: mockRefreshMultiplier,
    streak: 3,
    recentFeed: [],
    savvyPoints: 1200,
  }),
}));
jest.mock("../../../hooks/useMediaQuery", () => ({ useMediaQuery: () => mockMobile }));
jest.mock("../../../hooks/useActiveBoosts", () => ({ useActiveBoosts: () => [] }));
jest.mock("../../inventory/ActiveBoostsBar", () => () => null);
jest.mock("../../../lib/savvyWalletSound", () => ({
  ...jest.requireActual("../../../lib/savvyWalletSound"),
  playSavvyWalletSound: jest.fn(),
  playUiClick: jest.fn(),
}));

describe("SavvyWalletBubble desktop balance panel", () => {
  beforeEach(() => {
    mockMobile = false;
    mockMultiplier = 1;
    jest.useFakeTimers();
  });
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

test("the docked wallet and Power Bar read the same multiplier immediately, including while the bar fill animates", () => {
  mockMobile = true;
  mockMultiplier = 1.35;
  const view = () => (
    <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
      <UniversalBoostProgressBar />
      <div className="f10-assistant-dock">
        <SavvyWalletBubble />
        <button type="button">Open Savvy Scout</button>
      </div>
    </MemoryRouter>
  );
  const { container, rerender } = render(view());
  const pill = () => screen.getByRole("button", { name: /Savvy Wallet: 1,200 points/ });
  const multiplierLabel = () => container.querySelector(".f10-powerbar-active-label").textContent;
  expect(pill().textContent).toContain("1.35x");
  expect(multiplierLabel()).toBe("1.35x");
  expect(pill().querySelector("img").getAttribute("src")).toContain("savvy-points-coin");

  mockMultiplier = 1.45;
  rerender(view());
  expect(pill().textContent).toContain("1.45x");
  expect(multiplierLabel()).toBe("1.45x");
  expect(screen.getByRole("progressbar").getAttribute("aria-valuetext")).toContain("1.45x");

  fireEvent.click(pill());
  const panel = screen.getByRole("dialog", { name: "Savvy Wallet" });
  expect(panel.textContent).toContain("1.45x");
  expect(panel.querySelector(".savvy-mult-breakdown__final strong").textContent).toBe("1.45x");
  expect(panel.closest(".f10-assistant-dock").querySelector(".savvy-wallet-mobile-backdrop")).toBeTruthy();
  // Scrolling or swiping inside the sheet does not trigger the handle's collapse gesture.
  fireEvent.touchStart(panel, { touches: [{ clientY: 100 }] });
  fireEvent.touchEnd(panel, { changedTouches: [{ clientY: 220 }] });
  expect(screen.getByRole("dialog", { name: "Savvy Wallet" })).toBe(panel);
  fireEvent.keyDown(screen.getByRole("button", { name: "Minimize wallet" }), { key: "Escape" });
  expect(pill()).toBeTruthy();
  expect(container.querySelector(".savvy-wallet-mobile-backdrop")).toBeNull();
});
