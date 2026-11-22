import { buildApiUrl } from "../lib/runtimeApi";

const ALLOWED = new Set([
  "universe_demo_started",
  "universe_demo_step_viewed",
  "universe_demo_step_completed",
  "universe_demo_video_opened",
  "universe_demo_help_requested",
  "universe_demo_app_interaction",
  "universe_demo_rewards_visit",
  "universe_demo_completed",
]);

export function sendDemoEvent(name, props = {}) {
  if (!ALLOWED.has(name) || typeof window === "undefined") return;
  const safe = {};
  Object.entries(props).forEach(([key, value]) => {
    if (typeof value === "string") safe[key] = value.slice(0, 80);
    else if (typeof value === "number" && Number.isFinite(value)) safe[key] = value;
    else if (typeof value === "boolean") safe[key] = value;
  });
  const url = buildApiUrl("/universe-demo/event");
  if (!url) return;
  try {
    fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, props: safe }),
      keepalive: true,
    }).catch(() => {});
  } catch {
    /* Demo progress does not depend on analytics. */
  }
}
