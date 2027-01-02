import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SavvyFirstRunExperience from "../SavvyFirstRunExperience";
import { emitPowerToast } from "../../../lib/final10PowerFeedback";
import { FTUE_ACTION_EVENT } from "../../../lib/ftueConfig";
import { resetFirstRunNoticeMemoryForTests } from "../../../lib/firstRunNoticeSession";

const user = { id: "new-user" };
const notice = "Your Savvy balance is persistent.";
const scanPrompt = "Scan your first deal to start your run and build position";
const momentum = "Complete 2 more actions to lock your first status reward";
const tick = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const actions = () => act(() => {
  for (let i = 0; i < 2; i++) window.dispatchEvent(new Event(FTUE_ACTION_EVENT));
});
const view = (account = user) => (
  <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <SavvyFirstRunExperience user={account} />
  </MemoryRouter>
);
const finishCards = () => {
  act(() => window.dispatchEvent(new Event("f10:startup-boot-complete")));
  tick(1580);
  fireEvent.click(screen.getByRole("button", { name: "Skip" }));
};

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
  resetFirstRunNoticeMemoryForTests();
});
afterEach(() => jest.useRealTimers());

test("the delayed balance notice fades after 15 seconds and stops accepting input during exit", () => {
  render(view());
  act(() => emitPowerToast(5));
  tick(45000);
  expect(screen.getByText(notice)).toBeTruthy();
  tick(14999);
  const close = screen.getByRole("button", { name: "Dismiss Savvy balance notification" });
  expect(close.disabled).toBe(false);
  tick(1);
  expect(close.disabled).toBe(true);
  expect(close.closest(".savvy-firstrun-reinforce").getAttribute("aria-hidden")).toBe("true");
  tick(240);
  expect(screen.queryByText(notice)).toBeNull();
  actions();
  expect(screen.queryByText(notice)).toBeNull();
});

test("finishing onboarding and refreshing the user keeps the notice reachable; closing it suppresses later triggers and remounts", () => {
  const { rerender, unmount } = render(view());
  finishCards();
  rerender(view({ ...user, savvyPoints: 5 }));
  act(() => emitPowerToast(5));
  actions();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss Savvy balance notification" }));
  tick(240);
  expect(screen.queryByText(notice)).toBeNull();
  tick(45000);
  expect(screen.queryByText(notice)).toBeNull();

  unmount();
  // An otherwise eligible onboarding mount in the same browser session.
  localStorage.clear();
  render(view());
  act(() => emitPowerToast(10));
  actions();
  tick(45000);
  expect(screen.queryByText(notice)).toBeNull();
});

test("the first scan prompt can be dismissed or expire without a scan, and does not return in the same tab", () => {
  const { rerender, unmount } = render(view());
  finishCards();
  expect(screen.getByText(scanPrompt)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss first scan reminder" }));
  tick(240);
  expect(screen.queryByText(scanPrompt)).toBeNull();

  rerender(view({ ...user, savvyPoints: 1 }));
  expect(screen.queryByText(scanPrompt)).toBeNull();

  unmount();
  render(view());
  expect(screen.queryByText(scanPrompt)).toBeNull();
});

test("the first scan prompt auto-expires and a successful scan still hides it", () => {
  render(view());
  finishCards();
  expect(screen.getByText(scanPrompt)).toBeTruthy();
  tick(15000);
  tick(240);
  expect(screen.queryByText(scanPrompt)).toBeNull();
});

test("a successful scan hides the first scan prompt and a failed scan does not invent completion", () => {
  render(view());
  finishCards();
  expect(screen.getByText(scanPrompt)).toBeTruthy();
  act(() => window.dispatchEvent(new CustomEvent(FTUE_ACTION_EVENT, { detail: { type: "scan_failed" } })));
  expect(screen.getByText(scanPrompt)).toBeTruthy();
  expect(localStorage.getItem("f10_video_scanner_used")).toBeNull();

  localStorage.setItem("f10_video_scanner_used", "true");
  act(() => window.dispatchEvent(new CustomEvent(FTUE_ACTION_EVENT, { detail: { type: "scan" } })));
  tick(240);
  expect(screen.queryByText(scanPrompt)).toBeNull();
});

test("the status reward reminder shows briefly, can be dismissed, and does not re-trigger on rerender or refresh in the same tab", () => {
  const { rerender, unmount } = render(view());
  act(() => emitPowerToast(5));
  expect(screen.getByText(momentum)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Dismiss status reward reminder" }));
  tick(240);
  expect(screen.queryByText(momentum)).toBeNull();

  rerender(view({ ...user, savvyPoints: 8 }));
  act(() => window.dispatchEvent(new Event("focus")));
  expect(screen.queryByText(momentum)).toBeNull();

  unmount();
  render(view());
  expect(screen.queryByText(momentum)).toBeNull();
});

test("the status reward reminder auto-dismisses after 15 seconds and a new tab can show remaining progress", () => {
  const first = render(view());
  act(() => emitPowerToast(5));
  expect(screen.getByText(momentum)).toBeTruthy();
  tick(15000);
  tick(240);
  expect(screen.queryByText(momentum)).toBeNull();
  first.unmount();

  localStorage.setItem("f10_first_run_savvy_done_v1", "1");
  sessionStorage.clear();
  resetFirstRunNoticeMemoryForTests();
  render(view());
  expect(screen.getByText(momentum)).toBeTruthy();
});
