import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import SavvyFirstRunExperience from "../SavvyFirstRunExperience";
import { emitPowerToast } from "../../../lib/final10PowerFeedback";
import { FTUE_ACTION_EVENT } from "../../../lib/ftueConfig";

const user = { id: "new-user" };
const notice = "Your Savvy balance is persistent.";
const tick = (ms) => act(() => { jest.advanceTimersByTime(ms); });
const actions = () => act(() => {
  for (let i = 0; i < 2; i++) window.dispatchEvent(new Event(FTUE_ACTION_EVENT));
});
const view = (account = user) => (
  <MemoryRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
    <SavvyFirstRunExperience user={account} />
  </MemoryRouter>
);

beforeEach(() => {
  jest.useFakeTimers();
  localStorage.clear();
  sessionStorage.clear();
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
  act(() => window.dispatchEvent(new Event("f10:startup-boot-complete")));
  tick(1580);
  fireEvent.click(screen.getByRole("button", { name: "Skip" }));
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
