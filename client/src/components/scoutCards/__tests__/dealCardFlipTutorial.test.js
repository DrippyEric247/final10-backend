import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { useReducedMotion } from "framer-motion";
import { useAuth } from "../../../context/AuthContext";
import { api } from "../../../lib/api";
import SavvyInteractiveDemos from "../../onboarding/SavvyInteractiveDemos";
import ScoutDealDiscoveryResults from "../ScoutDealDiscoveryResults";
import { FLIP_CUE_MS } from "../DealCardFlipTutorial";
import { UNWRAP_MS } from "../SavvyPackOpening";

jest.mock("../../../context/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("../../../lib/api", () => ({ api: { put: jest.fn() } }));
jest.mock("../../../lib/analytics", () => ({ ANALYTICS_EVENTS: {}, trackEvent: jest.fn() }));
jest.mock("framer-motion", () => ({
  ...jest.requireActual("framer-motion"),
  useReducedMotion: jest.fn(),
}));

const entries = ["first", "second"].map((key, index) => ({
  key,
  item: {
    itemId: String(123 + index),
    itemWebUrl: `https://www.ebay.com/itm/${123 + index}`,
    title: `Listing ${key}`,
    price: 409.95,
  },
}));
const instruction = "Tap the Savvy Coin to discover the intelligence behind your deal.";
const tick = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const cell = (key = "first") => document.querySelector(`[data-card-key="${key}"]`);
const cardBackIsUp = (key) => cell(key).querySelector(".scout-card").classList.contains("is-flipped");

function openPack() {
  fireEvent.click(screen.getByRole("button", { name: /Tear open/ }));
  tick(1000);
}

async function unwrap(position) {
  fireEvent.click(screen.getByRole("button", { name: `Unwrap Deal Card ${position} of 2` }));
  tick(UNWRAP_MS);
  await act(async () => {});
}

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.clear();
  api.put.mockReset().mockResolvedValue({ data: { play: true } });
  useReducedMotion.mockReturnValue(false);
  useAuth.mockReturnValue({ user: { id: expect.getState().currentTestName }, token: "test-token" });
});

afterEach(() => jest.useRealTimers());

test("first individual unwrap starts the demo, holds the back for four seconds, and returns to front", async () => {
  render(<ScoutDealDiscoveryResults entries={entries} />);
  openPack();
  expect(api.put).not.toHaveBeenCalled();
  await unwrap(1);
  expect(api.put).toHaveBeenCalledWith(
    "/users/me/deal-card-flip-tutorial", null, expect.objectContaining({ headers: { Authorization: "Bearer test-token" } })
  );
  expect(screen.getByText(instruction)).toBeTruthy();
  tick(FLIP_CUE_MS);
  expect(cardBackIsUp()).toBe(true);
  expect(within(cell()).getByRole("link", { name: "View Deal" })).toBeTruthy();
  tick(4619);
  expect(cardBackIsUp()).toBe(true);
  tick(1);
  expect(cardBackIsUp()).toBe(false);
  tick(1000);
  await unwrap(2);
  expect(api.put).toHaveBeenCalledTimes(1);
  expect(cardBackIsUp("second")).toBe(false);
});

test("skipping on the back restores the front; tapping the coin takes over and stops auto-return", async () => {
  render(<MemoryRouter initialEntries={["/auctions"]}>
    <SavvyInteractiveDemos enabled />
    <ScoutDealDiscoveryResults entries={entries} />
  </MemoryRouter>);
  openPack();
  await unwrap(1);
  tick(FLIP_CUE_MS);
  expect(cardBackIsUp()).toBe(true);
  const skip = screen.getByRole("button", { name: "Skip tutorial" });
  fireEvent.pointerDown(skip);
  fireEvent.click(skip);
  expect(cardBackIsUp()).toBe(false);
  tick(1000);
  fireEvent.click(screen.getByRole("button", { name: "Show Me How This Works" }));
  expect(screen.getByText(instruction)).toBeTruthy();
  fireEvent.click(within(cell()).getByRole("button", { name: /Tap to reveal stats/ }));
  expect(cardBackIsUp()).toBe(true);
  tick(10000);
  expect(cardBackIsUp()).toBe(true);
  expect(api.put).toHaveBeenCalledTimes(1);
});

test("an account that already saw the tutorial on another device does not autoplay", async () => {
  api.put.mockResolvedValue({ data: { play: false } });
  render(<ScoutDealDiscoveryResults entries={entries} />);
  openPack();
  await unwrap(1);
  expect(api.put).toHaveBeenCalledTimes(1);
  expect(screen.queryByText(instruction)).toBeNull();
});

test("Reveal All does not claim the tutorial, and manual replay works without an unwrapped card", () => {
  render(<MemoryRouter initialEntries={["/auctions"]}>
    <SavvyInteractiveDemos enabled />
    <ScoutDealDiscoveryResults entries={entries} />
  </MemoryRouter>);
  fireEvent.click(screen.getByRole("button", { name: "Show Me How This Works" }));
  expect(screen.getByLabelText("Deal Card tutorial demo")).toBeTruthy();
  expect(screen.getByText(instruction)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Close demo" }));
  fireEvent.click(screen.getByRole("button", { name: "Reveal All" }));
  expect(api.put).not.toHaveBeenCalled();
});

test("reduced motion presents the back for four seconds without waiting for a flip animation", async () => {
  useReducedMotion.mockReturnValue(true);
  render(<ScoutDealDiscoveryResults entries={entries} />);
  openPack();
  await unwrap(1);
  tick(FLIP_CUE_MS);
  expect(cardBackIsUp()).toBe(true);
  tick(4000);
  expect(cardBackIsUp()).toBe(false);
});
