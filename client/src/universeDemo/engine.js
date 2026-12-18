import {
  ACTIVITIES,
  ACTIVITY_SET_BONUS,
  APPS,
  COMPLETION_BONUS,
  DEMO_STORAGE_KEY,
  INDUSTRIES,
  LISTINGS,
  PROBLEMS,
  REWARDS,
  SNIPE_AWARD,
  STARTING_BALANCE,
  STEPS,
  TRIP_ID,
  TRIP_OPTIONS,
  stepById,
} from "./catalog";
import {
  CHALLENGE_ACTIVITIES,
  CHALLENGE_XP,
  DEMO_XP_START,
  JOURNEY,
  rankTransition,
  rewardBreakdown,
} from "./progressionModel";
import { VALUE_PREF_DEFAULTS } from "./ps5ValueCompare";

export { DEMO_STORAGE_KEY, STARTING_BALANCE, COMPLETION_BONUS };

const LEDGER_LIMIT = 40;

export function createDemoState(now = 0) {
  return {
    version: 1,
    started: false,
    startedAt: null,
    soundOn: false,
    stepIndex: 0,
    completed: {},
    reviews: {},
    ledger: [],
    problemsSeen: [],
    nodesSeen: [],
    appsOpened: [],
    previewsOpened: [],
    listingViews: [],
    listingFilter: "all",
    snipeId: null,
    activities: [],
    tripId: TRIP_ID,
    trip: { flight: null, stay: null, car: null, dining: null, essential: null, route: null },
    rewardsOpened: false,
    rewardViewed: null,
    redeemed: [],
    videosOpened: [],
    industriesSeen: [],
    helpRequests: [],
    clickCounts: {},
    sectionOpens: {},
    lastInputAt: now,
    blockMessage: "",
    completionAwarded: false,
    celebrationSeen: false,
    demoXp: DEMO_XP_START,
    journeyIds: [],
    challengeActivity: null,
    challengeMultiplier: 1,
    challengeApplied: false,
    buyerPath: "savings",
    valuePrefs: {
      savings: { ...VALUE_PREF_DEFAULTS.savings },
      benefits: { ...VALUE_PREF_DEFAULTS.benefits },
    },
    valueCompared: false,
    valuePathsTried: [],
  };
}

function asIdList(value, allowed) {
  const ok = new Set(allowed);
  if (!Array.isArray(value)) return [];
  const out = [];
  value.forEach((item) => {
    const id = String(item || "");
    if (ok.has(id) && !out.includes(id)) out.push(id);
  });
  return out;
}

function sanitizeLedger(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  const out = [];
  value.forEach((entry) => {
    if (!entry || typeof entry.key !== "string" || seen.has(entry.key)) return;
    if (!Number.isFinite(entry.amount) || typeof entry.label !== "string") return;
    seen.add(entry.key);
    out.push({
      key: entry.key.slice(0, 80),
      amount: Math.round(entry.amount),
      label: entry.label.slice(0, 160),
      stepId: typeof entry.stepId === "string" ? entry.stepId.slice(0, 40) : "",
      at: Number.isFinite(entry.at) ? entry.at : 0,
    });
  });
  return out.slice(0, LEDGER_LIMIT);
}

export function normalizeDemoState(raw) {
  const base = createDemoState();
  if (!raw || typeof raw !== "object") return base;
  const trip = raw.trip && typeof raw.trip === "object" ? raw.trip : {};
  const completed = {};
  if (raw.completed && typeof raw.completed === "object") {
    STEPS.forEach((step) => {
      if (raw.completed[step.id] === true) completed[step.id] = true;
    });
  }
  const reviews = {};
  if (raw.reviews && typeof raw.reviews === "object") {
    STEPS.forEach((step) => {
      const review = raw.reviews[step.id];
      if (review && typeof review === "object" && review.stepId === step.id) reviews[step.id] = review;
    });
  }
  return {
    ...base,
    started: raw.started === true,
    startedAt: Number.isFinite(raw.startedAt) ? raw.startedAt : null,
    soundOn: raw.soundOn === true,
    stepIndex: Math.max(0, Math.min(STEPS.length, Number(raw.stepIndex) || 0)),
    completed,
    reviews,
    ledger: sanitizeLedger(raw.ledger),
    problemsSeen: asIdList(raw.problemsSeen, PROBLEMS.map((item) => item.id)),
    nodesSeen: asIdList(raw.nodesSeen, APPS.map((item) => item.id)),
    appsOpened: asIdList(raw.appsOpened, APPS.map((item) => item.id)),
    previewsOpened: asIdList(raw.previewsOpened, APPS.map((item) => item.id)),
    listingViews: asIdList(raw.listingViews, LISTINGS.map((item) => item.id)),
    listingFilter: ["all", "low"].includes(raw.listingFilter) ? raw.listingFilter : "all",
    snipeId: LISTINGS.some((item) => item.id === raw.snipeId) ? raw.snipeId : null,
    activities: asIdList(raw.activities, ACTIVITIES.map((item) => item.id)),
    tripId: TRIP_ID,
    trip: {
      flight: optionId(trip.flight, "flight"),
      stay: optionId(trip.stay, "stay"),
      car: optionId(trip.car, "car"),
      dining: optionId(trip.dining, "dining"),
      essential: optionId(trip.essential, "essential"),
      route: optionId(trip.route, "route"),
    },
    rewardsOpened: raw.rewardsOpened === true,
    rewardViewed: REWARDS.some((item) => item.id === raw.rewardViewed) ? raw.rewardViewed : null,
    redeemed: asIdList(raw.redeemed, REWARDS.map((item) => item.id)),
    videosOpened: asIdList(raw.videosOpened, STEPS.map((item) => item.id)),
    industriesSeen: asIdList(raw.industriesSeen, INDUSTRIES.map((item) => item.id)),
    helpRequests: Array.isArray(raw.helpRequests)
      ? raw.helpRequests
          .filter((item) => item && Number.isFinite(item.stepIndex))
          .slice(-12)
          .map((item) => ({ stepIndex: item.stepIndex, at: Number(item.at) || 0 }))
      : [],
    clickCounts: countMap(raw.clickCounts),
    sectionOpens: countMap(raw.sectionOpens),
    lastInputAt: Number.isFinite(raw.lastInputAt) ? raw.lastInputAt : 0,
    blockMessage: "",
    completionAwarded: raw.completionAwarded === true,
    celebrationSeen: raw.celebrationSeen === true,
    demoXp: Number.isFinite(raw.demoXp) ? Math.max(0, Math.round(raw.demoXp)) : DEMO_XP_START,
    journeyIds: asIdList(raw.journeyIds, JOURNEY.map((item) => item.id)),
    challengeActivity: CHALLENGE_ACTIVITIES.some((item) => item.id === raw.challengeActivity) ? raw.challengeActivity : null,
    challengeMultiplier: [1, 1.5, 2, 3].includes(raw.challengeMultiplier) ? raw.challengeMultiplier : 1,
    challengeApplied: raw.challengeApplied === true,
    buyerPath: raw.buyerPath === "benefits" ? "benefits" : "savings",
    valuePrefs: {
      savings: { ...VALUE_PREF_DEFAULTS.savings, ...(raw.valuePrefs?.savings || {}) },
      benefits: { ...VALUE_PREF_DEFAULTS.benefits, ...(raw.valuePrefs?.benefits || {}) },
    },
    valueCompared: raw.valueCompared === true,
    valuePathsTried: asIdList(raw.valuePathsTried, ["savings", "benefits"]),
  };
}

function optionId(value, group) {
  const id = String(value || "");
  return TRIP_OPTIONS[group].some((item) => item.id === id) ? id : null;
}

function countMap(value) {
  if (!value || typeof value !== "object") return {};
  const out = {};
  Object.entries(value).forEach(([key, count]) => {
    const n = Number(count);
    if (key && Number.isFinite(n) && n > 0) out[String(key).slice(0, 40)] = Math.min(99, Math.round(n));
  });
  return out;
}

export function demoBalance(state) {
  return STARTING_BALANCE + state.ledger.reduce((sum, entry) => sum + entry.amount, 0);
}

export function illustrativeValue(points) {
  return Math.round((points / 100) * 100) / 100;
}

function withLedger(state, entry, at) {
  if (!entry.amount) return state;
  if (state.ledger.some((item) => item.key === entry.key)) return state;
  return {
    ...state,
    ledger: [
      ...state.ledger,
      {
        key: entry.key,
        amount: entry.amount,
        label: entry.label,
        stepId: entry.stepId || "",
        at,
      },
    ].slice(-LEDGER_LIMIT),
  };
}

export function tripLines(state) {
  const lines = [];
  Object.entries(TRIP_OPTIONS).forEach(([group, options]) => {
    const selected = options.find((item) => item.id === state.trip[group]);
    if (!selected) return;
    lines.push({
      group,
      id: selected.id,
      label: selected.label,
      amount: selected.amount,
      fee: selected.fee,
      feeLabel: selected.feeLabel,
    });
  });
  return lines;
}

export function tripTotal(state) {
  return tripLines(state).reduce((sum, line) => sum + line.amount + line.fee, 0);
}

export function blockReason(stepId, state) {
  switch (stepId) {
    case "disconnected":
      return state.problemsSeen.length >= 3 ? "" : "Open at least three problem examples before finishing this step.";
    case "discover":
      return state.nodesSeen.length >= 2 ? "" : "Select at least two applications on the map.";
    case "apps":
      return state.appsOpened.length >= 1 ? "" : "Open at least one application card.";
    case "final10":
      return state.snipeId ? "" : "Run Simulate Quick Snipe on a low-competition demonstration listing.";
    case "value-lens":
      return state.valueCompared && state.valuePathsTried.length >= 1
        ? ""
        : "Compare demo PS5 options and press the confirmation button when the recommendation matches your priorities.";
    case "points":
      return state.activities.length >= 1 ? "" : "Complete at least one simulated qualifying activity.";
    case "progression":
      return state.challengeApplied ? "" : "Apply the simulated status challenge before leaving this step.";
    case "trip":
      return state.trip.flight && state.trip.stay ? "" : "Choose a sample flight and a sample stay. Nothing is booked.";
    case "rewards":
      return state.rewardsOpened && state.rewardViewed ? "" : "Open the marketplace and select a reward to review.";
    case "imagine":
      return state.industriesSeen.length >= 3 ? "" : "Open three industry examples.";
    default:
      return "This step is not ready.";
  }
}

function listingById(id) {
  return LISTINGS.find((item) => item.id === id) || null;
}

function applyActivityBonus(state, at) {
  if (state.activities.length < ACTIVITIES.length) return state;
  return withLedger(state, { ...ACTIVITY_SET_BONUS, stepId: "points" }, at);
}

export function buildReview(stepId, state) {
  const step = stepById(stepId);
  if (!step || !state.completed[stepId]) return null;
  const earned = state.ledger.filter((entry) => entry.stepId === stepId || (stepId === "final10" && entry.key.startsWith("snipe:")) || (stepId === "points" && entry.key.startsWith("activity:")) || (stepId === "rewards" && entry.key.startsWith("redeem:")));
  const base = {
    stepId,
    title: step.title,
    selected: [],
    accomplished: "",
    meaning: "These results stay inside the public demo. They are not bookings, bids, or production rewards.",
    connects: [],
    next: "",
    earned,
    reminders: [],
  };

  if (stepId === "disconnected") {
    const selected = PROBLEMS.filter((item) => state.problemsSeen.includes(item.id)).map((item) => item.title);
    return {
      ...base,
      selected,
      accomplished: `You opened ${selected.length} problem examples.`,
      meaning: "The examples describe friction people run into. They do not say every marketplace or competitor is unreliable.",
      connects: ["EyeSpySavvy"],
      next: "See how separate applications could share one ecosystem.",
      reminders: ["Trust follows evidence. Commercial relationships are not a hidden trust score."],
    };
  }

  if (stepId === "discover") {
    const selected = APPS.filter((item) => state.nodesSeen.includes(item.id)).map((item) => item.name);
    return {
      ...base,
      selected,
      accomplished: `You highlighted ${selected.length} applications on the map.`,
      meaning: "The map shows a shared layer for context, progression, and demo points. It is not a diagram of private infrastructure.",
      connects: selected,
      next: "Open the application directory and try a simulation.",
      reminders: ["Savvy Core is described here only as the shared ecosystem layer."],
    };
  }

  if (stepId === "apps") {
    const selected = APPS.filter((item) => state.appsOpened.includes(item.id)).map((item) => item.name);
    return {
      ...base,
      selected,
      accomplished: `You opened ${selected.join(", ")}.`,
      meaning: "Cards marked as previews are not live products. Final10 is a live product, and its station in this demo is still simulated.",
      connects: selected,
      next: "Try the Final10 demonstration with sample listings.",
      reminders: ["Unfinished applications are labeled as previews."],
    };
  }

  if (stepId === "final10") {
    const viewed = LISTINGS.filter((item) => state.listingViews.includes(item.id)).map((item) => item.title);
    const sniped = listingById(state.snipeId);
    return {
      ...base,
      selected: viewed,
      accomplished: sniped
        ? `You recorded simulated interest in “${sniped.title}.”`
        : "You browsed demonstration listings.",
      meaning: sniped
        ? "Quick Snipe here only records demo interest. No bid was sent to a marketplace, and the sample bid did not change."
        : "No Quick Snipe was recorded.",
      connects: ["Final10", "Savvy Points"],
      next: "See how the same product can have different “best” answers depending on your priorities.",
      reminders: ["Bidder counts, prices, and countdowns are demonstration data."],
    };
  }

  if (stepId === "value-lens") {
    const paths = state.valuePathsTried.length ? state.valuePathsTried : [state.buyerPath];
    return {
      ...base,
      selected: paths.map((id) => (id === "benefits" ? "Maximize benefits & long-term value" : "Maximize savings")),
      accomplished: "You compared demonstration PS5 options under at least one buyer path.",
      meaning:
        "Recommendations used demo asking prices and illustrative seller signals only. No verified sale history or forecasts were claimed.",
      connects: ["Final10", "Savvy Trust", "Savvy Core", "EyeSpySavvy"],
      next: "Earn illustrative Savvy Points in the demo wallet.",
      reminders: [
        "Check Savvy First — compare evidence, benefits, and total cost before you buy.",
        "Live Final10 can use real Browse asking prices; this station stays synthetic on purpose.",
      ],
    };
  }

  if (stepId === "points") {
    const selected = ACTIVITIES.filter((item) => state.activities.includes(item.id)).map((item) => item.label);
    return {
      ...base,
      selected,
      accomplished: selected.length
        ? `You completed ${selected.length} simulated qualifying ${selected.length === 1 ? "activity" : "activities"}.`
        : "No qualifying activity was completed.",
      meaning: "The balance is a demo wallet stored in this browser. It does not change a production Savvy Points account.",
      connects: ["Savvy Points", "Final10", "SavvyTrip", "BiteSavvy"],
      next: "See how eligible activity moves rank without spending points.",
      reminders: state.activities.length >= ACTIVITIES.length
        ? ["A simulated set bonus was added because all three sample activities were completed."]
        : ["Multipliers in this station are sample bonuses, not a live rewards formula."],
    };
  }

  if (stepId === "progression") {
    const activity = CHALLENGE_ACTIVITIES.find((item) => item.id === state.challengeActivity);
    const reward = rewardBreakdown(state.challengeMultiplier);
    const movement = rankTransition(DEMO_XP_START, state.demoXp);
    const journey = JOURNEY.filter((item) => state.journeyIds.includes(item.id));
    return {
      ...base,
      selected: [
        activity ? activity.label : "",
        state.challengeApplied ? `${reward.multiplier}× illustrative multiplier` : "",
        ...journey.map((item) => item.label),
      ].filter(Boolean),
      accomplished: state.challengeApplied
        ? `You applied an illustrative ${reward.multiplier}× multiplier to a ${reward.base}-point base. Demo reward: ${reward.total} points (${reward.base} base + ${reward.bonus} bonus).`
        : "The status challenge was not applied.",
      meaning: "Demo points changed by the reward total. Demo rank uses the live level curve and did not drop when points are redeemed. Neither one writes to a production account.",
      connects: ["Final10", "SavvyTrip", "BiteSavvy", "EzStay", "Savvy Rewards"],
      next: "Carry one Trip ID through a simulated travel plan.",
      reminders: [
        `Demo rank: ${movement.sentence}. This is the demo profile only.`,
        "Not every visit qualifies. The rewards browse station adds no progression.",
        "Membership rates (Free 1.0×, Premium 1.15×, Pro 1.35×) and timed events are separate from this slider.",
      ],
    };
  }

  if (stepId === "trip") {
    const lines = tripLines(state);
    return {
      ...base,
      selected: lines.map((line) => line.label),
      accomplished: `You planned with Trip ID ${state.tripId}. Sample total: $${tripTotal(state)}.`,
      meaning: "The total adds the sample choices you actually selected, including listed sample fees. It is not live inventory or a guaranteed saving.",
      connects: ["SavvyTrip", "EzStay", "BiteSavvy", "Final10", "AI-Go", "Savvy Points"],
      next: "Open the simulated rewards marketplace.",
      reminders: ["The same Trip ID is reused so the stations do not ask for the trip details again."],
    };
  }

  if (stepId === "rewards") {
    const viewed = REWARDS.find((item) => item.id === state.rewardViewed);
    const redeemed = REWARDS.filter((item) => state.redeemed.includes(item.id)).map((item) => item.name);
    return {
      ...base,
      selected: [viewed ? viewed.name : "", ...redeemed].filter(Boolean),
      accomplished: redeemed.length
        ? `You simulated redemption of ${redeemed.join(", ")}.`
        : `You reviewed ${viewed ? viewed.name : "a reward"} and did not redeem it.`,
      meaning: "100 demo points represent $1 only inside this demonstration. No payment, purchase, or partner redemption occurred.",
      connects: ["Savvy Rewards", "Savvy Points"],
      next: "Look at how the same pattern could extend to more industries.",
      reminders: ["Actual redemption values depend on the applicable program and partner agreements."],
    };
  }

  const selected = INDUSTRIES.filter((item) => state.industriesSeen.includes(item.id)).map((item) => item.name);
  return {
    ...base,
    selected,
    accomplished: `You opened ${selected.length} industry examples.`,
    meaning: "The closing vision is prospective. It does not mean those industries are already integrated.",
    connects: ["EyeSpySavvy"],
    next: "Replay any station, or continue to the community and contact links.",
    reminders: state.completionAwarded
      ? [`A simulated completion reward of ${COMPLETION_BONUS} demo points is in this browser only.`]
      : [],
  };
}

export function demoReduce(state, action) {
  const at = Number.isFinite(action.at) ? action.at : 0;
  switch (action.type) {
    case "replace":
      return normalizeDemoState(action.state);
    case "reset":
      return createDemoState(at);
    case "touch":
      return { ...state, lastInputAt: at, blockMessage: "" };
    case "sound":
      return { ...state, soundOn: action.on === true };
    case "start":
      if (state.started) return { ...state, stepIndex: Math.max(state.stepIndex, 1), lastInputAt: at };
      return { ...state, started: true, startedAt: at, stepIndex: 1, lastInputAt: at };
    case "goto": {
      const stepIndex = Math.max(0, Math.min(STEPS.length, Number(action.stepIndex) || 0));
      const key = String(stepIndex);
      return {
        ...state,
        stepIndex,
        lastInputAt: at,
        blockMessage: "",
        sectionOpens: { ...state.sectionOpens, [key]: (state.sectionOpens[key] || 0) + 1 },
      };
    }
    case "click": {
      const key = String(action.key || "").slice(0, 40);
      if (!key) return state;
      return {
        ...state,
        lastInputAt: at,
        clickCounts: { ...state.clickCounts, [key]: Math.min(99, (state.clickCounts[key] || 0) + 1) },
      };
    }
    case "problem": {
      const id = String(action.id || "");
      if (!PROBLEMS.some((item) => item.id === id)) return state;
      const problemsSeen = state.problemsSeen.includes(id) ? state.problemsSeen : [...state.problemsSeen, id];
      return { ...state, problemsSeen, lastInputAt: at, blockMessage: "" };
    }
    case "node": {
      const id = String(action.id || "");
      if (!APPS.some((item) => item.id === id)) return state;
      const nodesSeen = state.nodesSeen.includes(id) ? state.nodesSeen : [...state.nodesSeen, id];
      return { ...state, nodesSeen, lastInputAt: at, blockMessage: "" };
    }
    case "app": {
      const id = String(action.id || "");
      if (!APPS.some((item) => item.id === id)) return state;
      const appsOpened = state.appsOpened.includes(id) ? state.appsOpened : [...state.appsOpened, id];
      return { ...state, appsOpened, lastInputAt: at, blockMessage: "" };
    }
    case "preview": {
      const id = String(action.id || "");
      if (!APPS.some((item) => item.id === id)) return state;
      const previewsOpened = state.previewsOpened.includes(id) ? state.previewsOpened : [...state.previewsOpened, id];
      return { ...state, previewsOpened, lastInputAt: at };
    }
    case "filter":
      return { ...state, listingFilter: action.filter === "low" ? "low" : "all", lastInputAt: at };
    case "listing": {
      const id = String(action.id || "");
      if (!listingById(id)) return state;
      const listingViews = state.listingViews.includes(id) ? state.listingViews : [...state.listingViews, id];
      return { ...state, listingViews, lastInputAt: at, blockMessage: "" };
    }
    case "snipe": {
      const listing = listingById(action.id);
      if (!listing || listing.competition !== "low") {
        return { ...state, blockMessage: "Quick Snipe in this demo is limited to low-competition sample listings." };
      }
      const key = `snipe:${listing.id}`;
      const next = withLedger(
        { ...state, snipeId: listing.id, lastInputAt: at, blockMessage: "" },
        { key, amount: SNIPE_AWARD.amount, label: `${SNIPE_AWARD.label}: ${listing.title}`, stepId: "final10" },
        at
      );
      return next.snipeId === listing.id ? { ...next, snipeId: listing.id } : next;
    }
    case "buyer-path": {
      const path = action.path === "benefits" ? "benefits" : "savings";
      const tried = state.valuePathsTried.includes(path) ? state.valuePathsTried : [...state.valuePathsTried, path];
      return { ...state, buyerPath: path, valuePathsTried: tried, lastInputAt: at, blockMessage: "" };
    }
    case "value-pref": {
      const path = action.path === "benefits" ? "benefits" : "savings";
      const key = String(action.key || "").slice(0, 40);
      if (!key) return state;
      return {
        ...state,
        valuePrefs: {
          ...state.valuePrefs,
          [path]: { ...state.valuePrefs[path], [key]: action.value === true },
        },
        lastInputAt: at,
        blockMessage: "",
      };
    }
    case "value-compared":
      return { ...state, valueCompared: true, lastInputAt: at, blockMessage: "" };
    case "activity": {
      const activity = ACTIVITIES.find((item) => item.id === action.id);
      if (!activity || state.activities.includes(activity.id)) return { ...state, lastInputAt: at };
      const withActivity = withLedger(
        { ...state, activities: [...state.activities, activity.id], lastInputAt: at, blockMessage: "" },
        { key: `activity:${activity.id}`, amount: activity.amount, label: activity.label, stepId: "points" },
        at
      );
      return applyActivityBonus(withActivity, at);
    }
    case "journey": {
      const item = JOURNEY.find((entry) => entry.id === action.id);
      if (!item || state.journeyIds.includes(item.id)) return { ...state, lastInputAt: at };
      return {
        ...state,
        journeyIds: [...state.journeyIds, item.id],
        demoXp: state.demoXp + (item.qualifies ? item.xp : 0),
        lastInputAt: at,
        blockMessage: "",
      };
    }
    case "challenge-activity": {
      const activity = CHALLENGE_ACTIVITIES.find((item) => item.id === action.id);
      if (!activity || state.challengeApplied) return state;
      return { ...state, challengeActivity: activity.id, lastInputAt: at, blockMessage: "" };
    }
    case "challenge-multiplier": {
      const reward = rewardBreakdown(action.multiplier);
      if (state.challengeApplied) return state;
      return { ...state, challengeMultiplier: reward.multiplier, lastInputAt: at };
    }
    case "challenge-apply": {
      if (state.challengeApplied) return state;
      if (!state.challengeActivity) {
        return { ...state, blockMessage: "Select a qualifying activity first." };
      }
      const reward = rewardBreakdown(state.challengeMultiplier);
      const activity = CHALLENGE_ACTIVITIES.find((item) => item.id === state.challengeActivity);
      const next = withLedger(
        {
          ...state,
          challengeApplied: true,
          demoXp: state.demoXp + CHALLENGE_XP,
          lastInputAt: at,
          blockMessage: "",
        },
        {
          key: "challenge:reward",
          amount: reward.total,
          label: `Illustrative challenge: ${reward.base} base + ${reward.bonus} bonus at ${reward.multiplier}× (${activity.label})`,
          stepId: "progression",
        },
        at
      );
      return next;
    }
    case "trip": {
      const group = String(action.group || "");
      if (!TRIP_OPTIONS[group]) return state;
      const id = optionId(action.id, group);
      if (!id) return state;
      return { ...state, trip: { ...state.trip, [group]: id }, lastInputAt: at, blockMessage: "" };
    }
    case "rewards-open":
      return { ...state, rewardsOpened: true, lastInputAt: at, blockMessage: "" };
    case "reward": {
      const reward = REWARDS.find((item) => item.id === action.id);
      if (!reward) return state;
      return { ...state, rewardsOpened: true, rewardViewed: reward.id, lastInputAt: at, blockMessage: "" };
    }
    case "redeem": {
      const reward = REWARDS.find((item) => item.id === action.id);
      if (!reward) return state;
      if (state.redeemed.includes(reward.id)) return { ...state, rewardViewed: reward.id, blockMessage: "" };
      if (demoBalance(state) < reward.points) {
        return {
          ...state,
          rewardsOpened: true,
          rewardViewed: reward.id,
          blockMessage: `The demo balance does not cover ${reward.points} points for ${reward.name}.`,
        };
      }
      const next = withLedger(
        { ...state, rewardsOpened: true, rewardViewed: reward.id, redeemed: [...state.redeemed, reward.id], blockMessage: "" },
        { key: `redeem:${reward.id}`, amount: -reward.points, label: `Simulated redemption: ${reward.name}`, stepId: "rewards" },
        at
      );
      return next;
    }
    case "video": {
      const id = String(action.stepId || "");
      if (!stepById(id)) return state;
      const videosOpened = state.videosOpened.includes(id) ? state.videosOpened : [...state.videosOpened, id];
      return { ...state, videosOpened, lastInputAt: at };
    }
    case "celebration-seen":
      return { ...state, celebrationSeen: true };
    case "help":
      return {
        ...state,
        lastInputAt: at,
        helpRequests: [...state.helpRequests, { stepIndex: state.stepIndex, at }].slice(-12),
      };
    case "industry": {
      const id = String(action.id || "");
      if (!INDUSTRIES.some((item) => item.id === id)) return state;
      const industriesSeen = state.industriesSeen.includes(id) ? state.industriesSeen : [...state.industriesSeen, id];
      return { ...state, industriesSeen, lastInputAt: at, blockMessage: "" };
    }
    case "complete": {
      const step = stepByIndexFromState(state);
      if (!step) return state;
      const reason = blockReason(step.id, state);
      if (reason) return { ...state, blockMessage: reason };
      let next = {
        ...state,
        blockMessage: "",
        completed: { ...state.completed, [step.id]: true },
        lastInputAt: at,
      };
      next = withLedger(next, { ...step.award, stepId: step.id }, at);
      if (STEPS.every((item) => next.completed[item.id])) {
        next = withLedger(
          next,
          { key: "completion_bonus", amount: COMPLETION_BONUS, label: "Simulated universe completion reward", stepId: "complete" },
          at
        );
        next = { ...next, completionAwarded: true };
      }
      return { ...next, reviews: { ...next.reviews, [step.id]: buildReview(step.id, { ...next, completed: next.completed }) } };
    }
    default:
      return state;
  }
}

function stepByIndexFromState(state) {
  if (state.stepIndex <= 0) return null;
  return STEPS[state.stepIndex - 1] || null;
}

export function skippedSteps(state) {
  if (state.stepIndex <= 1) return [];
  return STEPS.slice(0, state.stepIndex - 1).filter((step) => !state.completed[step.id]);
}

export function readDemoState() {
  if (typeof window === "undefined") return { state: createDemoState(), storage: "memory" };
  try {
    const raw = window.localStorage.getItem(DEMO_STORAGE_KEY);
    if (!raw) return { state: createDemoState(Date.now()), storage: "local" };
    return { state: normalizeDemoState(JSON.parse(raw)), storage: "local" };
  } catch {
    return { state: createDemoState(Date.now()), storage: "unavailable" };
  }
}

export function writeDemoState(state) {
  if (typeof window === "undefined") return false;
  try {
    const { blockMessage, ...persisted } = state;
    window.localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(persisted));
    return true;
  } catch {
    return false;
  }
}

export function completionCount(state) {
  return STEPS.filter((step) => state.completed[step.id]).length;
}

export function visibleListings(state) {
  if (state.listingFilter === "low") return LISTINGS.filter((item) => item.competition === "low");
  return LISTINGS;
}
