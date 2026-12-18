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

const STEP_IDS = [
  "disconnected",
  "discover",
  "apps",
  "final10",
  "points",
  "progression",
  "trip",
  "rewards",
  "imagine",
];

const counts = new Map();
const facets = new Map();
const recent = [];
const RECENT_LIMIT = 80;

function bump(map, key) {
  map.set(key, (map.get(key) || 0) + 1);
}

function cleanProps(props) {
  const out = {};
  if (!props || typeof props !== "object") return out;
  Object.entries(props).forEach(([key, value]) => {
    if (!/^[a-zA-Z0-9_]{1,32}$/.test(key)) return;
    if (typeof value === "string") out[key] = value.slice(0, 80);
    else if (typeof value === "number" && Number.isFinite(value)) out[key] = value;
    else if (typeof value === "boolean") out[key] = value;
  });
  return out;
}

function acceptDemoEvent(name, props) {
  if (!ALLOWED.has(name)) return { ok: false, code: "UNKNOWN_EVENT" };
  const safe = cleanProps(props);
  const stepId = STEP_IDS.includes(safe.stepId) ? safe.stepId : "";
  const appId = typeof safe.appId === "string" ? safe.appId : "";
  bump(counts, name);
  if (stepId) bump(facets, `${name}:${stepId}`);
  if (name === "universe_demo_app_interaction" && appId) bump(facets, `app:${appId}`);
  recent.push({ name, stepId, appId, at: Date.now() });
  if (recent.length > RECENT_LIMIT) recent.shift();
  return { ok: true };
}

function rate(part, whole) {
  if (!whole) return null;
  return Math.round((part / whole) * 1000) / 1000;
}

function demoReport() {
  const started = counts.get("universe_demo_started") || 0;
  const completed = counts.get("universe_demo_completed") || 0;
  return {
    source: "in_memory_process",
    note: "Counts are events this server process actually received. They reset when the process restarts and are not a multi-server total.",
    started,
    completed,
    completionRate: rate(completed, started),
    helpRequests: counts.get("universe_demo_help_requested") || 0,
    videosOpened: counts.get("universe_demo_video_opened") || 0,
    rewardsVisits: counts.get("universe_demo_rewards_visit") || 0,
    steps: STEP_IDS.map((stepId) => {
      const viewed = facets.get(`universe_demo_step_viewed:${stepId}`) || 0;
      const done = facets.get(`universe_demo_step_completed:${stepId}`) || 0;
      return {
        stepId,
        viewed,
        completed: done,
        completionRate: rate(done, viewed),
        dropOff: Math.max(0, viewed - done),
      };
    }),
    appInteractions: [...facets.entries()]
      .filter(([key]) => key.startsWith("app:"))
      .map(([key, count]) => ({ appId: key.slice(4), count })),
    recent: recent.slice(-40),
  };
}

function resetDemoAnalytics() {
  counts.clear();
  facets.clear();
  recent.length = 0;
}

module.exports = {
  ALLOWED,
  acceptDemoEvent,
  demoReport,
  resetDemoAnalytics,
};
