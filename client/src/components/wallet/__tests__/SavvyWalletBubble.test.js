import React from "react";
import "@testing-library/jest-dom";
import { act, render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SavvyWalletBubble from "../SavvyWalletBubble";
import UniversalBoostProgressBar from "../../UniversalBoostProgressBar";
import { WALLET_AWARD_EVENT } from "../../../lib/pointsEngine";

let mockMobile = false;
let mockMultiplier = 1;
let mockBalance = 1200;
let mockAccount = "u1";
const mockRefreshMultiplier = jest.fn();
jest.mock("../../../context/AuthContext", () => ({ useAuth: () => ({ user: { id: mockAccount } }) }));
jest.mock("../../../lib/useAppConfig", () => ({ useAppConfig: () => ({ cfg: { savvyCashbackPreview: false } }) }));
jest.mock("../../../store/savvyStore", () => ({
  useSavvyPoints: () => ({
    displaySavvy: mockBalance,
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
    savvyPoints: mockBalance,
    lifetimeEarned: mockBalance,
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

const minimizeButton = () => screen.getByRole("button", { name: "Minimize Savvy Wallet" });
const expandButton = () => screen.getByRole("button", { name: "Expand Savvy Wallet" });

beforeEach(() => {
  localStorage.clear();
  mockMobile = false;
  mockMultiplier = 1;
  mockBalance = 1200;
  mockAccount = "u1";
});
afterEach(() => jest.useRealTimers());

test("the same chevron preserves focus and keeps the selected state while idle", () => {
  jest.useFakeTimers();
  const { container } = render(<SavvyWalletBubble />);
  const button = minimizeButton();
  expect(button).toHaveAttribute("aria-expanded", "true");
  expect(button.querySelector("svg")).toHaveClass("lucide-chevron-down");
  expect(screen.getByRole("button", { name: "Camo Locker" })).toBeInTheDocument();
  act(() => { jest.advanceTimersByTime(60000); });
  expect(minimizeButton()).toBe(button);

  button.focus();
  fireEvent.click(button);
  expect(expandButton()).toBe(button);
  expect(button).toHaveFocus();
  expect(button).toHaveAttribute("aria-expanded", "false");
  expect(button.querySelector("svg")).toHaveClass("lucide-chevron-up");
  expect(container.querySelector(`#${button.getAttribute("aria-controls")}`)).toHaveAttribute("inert");
  expect(screen.queryByRole("button", { name: "Camo Locker" })).toBeNull();

  fireEvent.click(button);
  expect(minimizeButton()).toBe(button);
  expect(button).toHaveFocus();
});

test("the preference survives remount and layout changes and does not leak to another account", () => {
  const firstView = render(<SavvyWalletBubble />);
  fireEvent.click(minimizeButton());
  firstView.unmount();

  const { rerender } = render(<SavvyWalletBubble />);
  expect(expandButton()).toBeVisible();
  mockMobile = true;
  rerender(<SavvyWalletBubble />);
  expect(expandButton()).toBeVisible();
  fireEvent.click(expandButton());
  expect(screen.getByRole("dialog", { name: "Savvy Wallet" })).toBeVisible();

  mockAccount = "u2";
  rerender(<SavvyWalletBubble />);
  expect(expandButton()).toBeVisible();
  mockAccount = "u1";
  rerender(<SavvyWalletBubble />);
  expect(minimizeButton()).toBeVisible();
});

test("a minimized desktop wallet updates the balance and records the award without reopening", () => {
  const { rerender } = render(<SavvyWalletBubble />);
  fireEvent.click(minimizeButton());

  mockBalance = 1205;
  rerender(<SavvyWalletBubble />);
  act(() => {
    window.dispatchEvent(new CustomEvent(WALLET_AWARD_EVENT, { detail: { amount: 5, mirrorOnly: true } }));
  });
  expect(expandButton()).toHaveAttribute("aria-expanded", "false");
  const pill = screen.getByRole("button", { name: /Savvy Wallet: 1,205 points/ });
  expect(pill).toHaveTextContent("+5 Savvy");

  fireEvent.click(expandButton());
  expect(screen.getByRole("list")).toHaveTextContent("+5");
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
  const walletAction = screen.getByRole("button", { name: "Earnings detail" });
  walletAction.focus();
  fireEvent.keyDown(walletAction, { key: "Escape" });
  expect(pill()).toBeTruthy();
  expect(expandButton()).toHaveFocus();
  expect(container.querySelector(".savvy-wallet-mobile-backdrop")).toBeNull();

  fireEvent.click(expandButton());
  fireEvent.click(screen.getByRole("button", { name: "Close Savvy Wallet" }));
  expect(expandButton()).toBeVisible();
});
