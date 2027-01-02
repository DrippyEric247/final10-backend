import {
  claimMomentumReminderThisTab,
  claimScanPromptThisTab,
  markFirstPointsSeen,
  recordPostRewardAction,
  remainingStatusRewardActions,
  shouldShowMomentumReminder,
  shouldShowScanPrompt,
  statusRewardReminderCopy,
  resetFirstRunNoticeMemoryForTests,
} from "../firstRunNoticeSession";

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  resetFirstRunNoticeMemoryForTests();
});

test("scan prompt eligibility ends after a completed scan or a tab claim", () => {
  expect(shouldShowScanPrompt()).toBe(true);
  expect(claimScanPromptThisTab()).toBe(true);
  expect(shouldShowScanPrompt()).toBe(false);
  sessionStorage.clear();
  localStorage.setItem("f10_video_scanner_used", "true");
  expect(shouldShowScanPrompt()).toBe(false);
});

test("status reward reminder tracks remaining actions without changing the two-action goal", () => {
  expect(shouldShowMomentumReminder()).toBe(false);
  markFirstPointsSeen();
  expect(remainingStatusRewardActions()).toBe(2);
  expect(statusRewardReminderCopy()).toBe("Complete 2 more actions to lock your first status reward");
  recordPostRewardAction();
  expect(statusRewardReminderCopy()).toBe("Complete 1 more action to lock your first status reward");
  expect(claimMomentumReminderThisTab()).toBe(true);
  expect(shouldShowMomentumReminder()).toBe(false);
  sessionStorage.clear();
  resetFirstRunNoticeMemoryForTests();
  expect(shouldShowMomentumReminder()).toBe(true);
  recordPostRewardAction();
  expect(remainingStatusRewardActions()).toBe(0);
  expect(shouldShowMomentumReminder()).toBe(false);
});
