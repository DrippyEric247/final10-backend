import { STEPS } from "./catalog";
import { blockReason, skippedSteps } from "./engine";

export const SCOUT_COOLDOWN_MS = 75000;
export const SCOUT_IDLE_MS = 45000;

const HELP = Object.fromEntries(STEPS.map((step, index) => [index + 1, step.help]));

/**
 * Suggestions come only from counters the demo records.
 * `helpRequest` is the visitor's latest manual request timestamp, or 0.
 */
export function evaluateScout(input) {
  const now = input.now || 0;
  const stepIndex = input.stepIndex || 0;
  const helpAt = input.helpAt || 0;
  const explicit = helpAt > (input.answeredHelpAt || 0);

  if (!explicit && input.interacting) return null;
  if (!explicit && now < (input.dismissedUntil || 0)) return null;
  if (!explicit && now - (input.lastShownAt || 0) < SCOUT_COOLDOWN_MS) return null;

  if (explicit) {
    return {
      key: `help:${helpAt}`,
      reason: "help",
      message: HELP[stepIndex] || "Use the progress tracker to move between steps, or stay on this one and try the controls in the panel.",
    };
  }

  const skipped = skippedSteps({ stepIndex, completed: input.completed || {} });
  if (skipped.length) {
    return {
      key: `skip:${skipped[0].id}`,
      reason: "skipped",
      message: `You skipped “${skipped[0].title}.” You can jump back from the progress tracker.`,
    };
  }

  const repeated = Object.values(input.clickCounts || {}).some((count) => count >= 3);
  if (repeated) {
    return {
      key: "repeat-click",
      reason: "repeat",
      message: "Need a little help exploring this feature?",
    };
  }

  if ((input.sectionOpens || {})[String(stepIndex)] >= 3) {
    return {
      key: `reopen:${stepIndex}`,
      reason: "reopen",
      message: "Want to see how this connects to another Savvy app?",
    };
  }

  const step = STEPS[stepIndex - 1];
  if (step && input.state && !input.state.completed?.[step.id] && blockReason(step.id, input.state) === "") {
    return {
      key: `almost:${step.id}`,
      reason: "almost",
      message: "You're almost finished with this step!",
    };
  }

  if (step && !(input.videosOpened || []).includes(step.id) && (input.idleMs || 0) >= 20000 && (input.idleMs || 0) < SCOUT_IDLE_MS) {
    return {
      key: `video:${step.id}`,
      reason: "video",
      message: "There's a walkthrough video available if you'd rather watch.",
    };
  }

  if ((input.idleMs || 0) >= SCOUT_IDLE_MS && stepIndex > 0) {
    return {
      key: `idle:${stepIndex}`,
      reason: "idle",
      message: "Need a little help exploring this feature?",
    };
  }

  return null;
}
