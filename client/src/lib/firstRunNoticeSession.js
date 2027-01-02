/**
 * Tab-session lifecycle for promotional first-run notices.
 * Actual scan/reward progress stays in localStorage and wallet UI.
 */

export const FIRST_POINTS_SEEN_KEY = "f10_first_points_seen_v1";
export const POST_REWARD_ACTIONS_KEY = "f10_first_status_reward_actions_v1";
export const SCAN_PROMPT_DISMISSED_KEY = "f10_first_scan_prompt_dismissed_v1";
export const MOMENTUM_DISMISSED_KEY = "f10_status_reward_reminder_dismissed_v1";
export const STATUS_REWARD_ACTIONS_NEEDED = 2;
export const NOTICE_VISIBLE_MS = 15000;
export const NOTICE_FADE_MS = 240;

const memoryFlags = new Set();

function readSessionFlag(key) {
  if (memoryFlags.has(key)) return true;
  try {
    return sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function writeSessionFlag(key) {
  memoryFlags.add(key);
  try {
    sessionStorage.setItem(key, "1");
  } catch {
    /* Keep the in-memory tab guard when storage is blocked. */
  }
}

export function hasCompletedFirstScan() {
  try {
    return (
      localStorage.getItem("f10_video_scanner_used") === "true" ||
      localStorage.getItem("f10_scan_complete") === "true"
    );
  } catch {
    return false;
  }
}

export function hasSeenFirstPoints() {
  try {
    return localStorage.getItem(FIRST_POINTS_SEEN_KEY) === "1";
  } catch {
    return false;
  }
}

export function markFirstPointsSeen() {
  try {
    localStorage.setItem(FIRST_POINTS_SEEN_KEY, "1");
  } catch {
    /* ignore */
  }
}

export function readPostRewardActionCount() {
  try {
    const n = Number(localStorage.getItem(POST_REWARD_ACTIONS_KEY) || 0);
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

export function recordPostRewardAction() {
  const next = Math.min(STATUS_REWARD_ACTIONS_NEEDED, readPostRewardActionCount() + 1);
  try {
    localStorage.setItem(POST_REWARD_ACTIONS_KEY, String(next));
  } catch {
    /* ignore */
  }
  return next;
}

export function remainingStatusRewardActions() {
  if (!hasSeenFirstPoints()) return STATUS_REWARD_ACTIONS_NEEDED;
  return Math.max(0, STATUS_REWARD_ACTIONS_NEEDED - readPostRewardActionCount());
}

export function statusRewardReminderCopy(remaining = remainingStatusRewardActions()) {
  if (remaining <= 0) return "";
  if (remaining === 1) return "Complete 1 more action to lock your first status reward";
  return `Complete ${remaining} more actions to lock your first status reward`;
}

export function isScanPromptDismissedThisTab() {
  return readSessionFlag(SCAN_PROMPT_DISMISSED_KEY);
}

export function dismissScanPromptThisTab() {
  writeSessionFlag(SCAN_PROMPT_DISMISSED_KEY);
}

export function isMomentumReminderDismissedThisTab() {
  return readSessionFlag(MOMENTUM_DISMISSED_KEY);
}

export function dismissMomentumReminderThisTab() {
  writeSessionFlag(MOMENTUM_DISMISSED_KEY);
}

export function claimScanPromptThisTab() {
  if (!shouldShowScanPrompt()) return false;
  dismissScanPromptThisTab();
  return true;
}

export function claimMomentumReminderThisTab() {
  if (!shouldShowMomentumReminder()) return false;
  dismissMomentumReminderThisTab();
  return true;
}

export function shouldShowScanPrompt() {
  return !hasCompletedFirstScan() && !isScanPromptDismissedThisTab();
}

export function shouldShowMomentumReminder() {
  return (
    hasSeenFirstPoints() &&
    remainingStatusRewardActions() > 0 &&
    !isMomentumReminderDismissedThisTab()
  );
}

export function resetFirstRunNoticeMemoryForTests() {
  memoryFlags.clear();
}
