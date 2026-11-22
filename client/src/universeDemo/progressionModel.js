import {
  ACCOUNT_RANKS,
  cumulativeXpForLevel,
  deriveAccountProgression,
} from "@savvy/core/config/accountProgression";
import { SAVVY_TIER_MULTIPLIERS } from "../lib/tierMultiplier";

/** Simulated head start: 80 XP short of Silver (level 10), using the live XP curve. */
export const DEMO_XP_START = cumulativeXpForLevel(10) - 80;
export const CHALLENGE_BASE_POINTS = 100;
export const CHALLENGE_XP = 100;

/** Educational slider. These are not the live membership rates. */
export const ILLUSTRATIVE_MULTIPLIERS = Object.freeze([1, 1.5, 2, 3]);

/**
 * Live membership earning rates from client tierMultiplier.
 * Separate from account rank (Bronze–Legend).
 */
export const MEMBERSHIP_EARNING = Object.freeze([
  { id: "free", label: "Free", multiplier: SAVVY_TIER_MULTIPLIERS.free },
  { id: "core", label: "Premium", multiplier: SAVVY_TIER_MULTIPLIERS.core },
  { id: "pro", label: "Pro", multiplier: SAVVY_TIER_MULTIPLIERS.pro },
]);

/** Temporary promotions from the live earnings config. Not applied by the slider. */
export const TEMPORARY_PROMOTIONS = Object.freeze([
  { id: "double", label: "Double Points", note: "A limited event. It is not always on." },
  { id: "triple", label: "Triple Points", note: "A limited event. Premium and Pro add an extra event percentage." },
  { id: "mythic", label: "Mythic 3×", note: "A timed 3× earnings boost. The product duration is 5 hours." },
]);

/** Deal-streak additives from server savvyMultiplierConfig. Highest match wins. */
export const STREAK_MARKERS = Object.freeze([
  { deals: 3, additive: 0.05 },
  { deals: 5, additive: 0.1 },
  { deals: 10, additive: 0.15 },
]);

export const JOURNEY = Object.freeze([
  {
    id: "deal",
    app: "Final10",
    label: "Discover a qualifying deal",
    xp: 40,
    qualifies: true,
    rule: "Final10 counts a qualifying deal. Opening a page is not enough.",
  },
  {
    id: "food",
    app: "BiteSavvy",
    label: "Complete an eligible food purchase",
    xp: 40,
    qualifies: true,
    rule: "BiteSavvy counts an eligible completed purchase. Browsing a menu does not.",
  },
  {
    id: "plan",
    app: "SavvyTrip",
    label: "Complete a qualifying trip-planning milestone",
    xp: 40,
    qualifies: true,
    rule: "SavvyTrip counts a finished milestone. Editing a field does not.",
  },
  {
    id: "stay",
    app: "EzStay",
    label: "Complete an eligible participating hotel booking",
    xp: 40,
    qualifies: true,
    rule: "EzStay counts an eligible participating booking. A search does not.",
  },
  {
    id: "browse",
    app: "Savvy Rewards",
    label: "Explore available redemption opportunities",
    xp: 0,
    qualifies: false,
    rule: "Looking at rewards is recorded here, and browsing does not add progression.",
  },
]);

export const CHALLENGE_ACTIVITIES = Object.freeze([
  { id: "deal", label: "Qualifying deal discovery", app: "Final10" },
  { id: "plan", label: "Qualifying trip milestone", app: "SavvyTrip" },
]);

export const SAMPLE_CHALLENGES = Object.freeze([
  { id: "final10_deal_hunter", title: "Deal Hunter", detail: "Find qualifying deals. Daily Final10 contract. Target 5." },
  { id: "final10_auction_closer", title: "Auction Closer", detail: "Win a tracked auction. This demo cannot win one." },
  { id: "final10_savvy_streak", title: "Savvy Streak", detail: "Complete a 5-deal Deal Streak. Weekly Final10 contract." },
]);

export function rewardBreakdown(multiplier) {
  const allowed = ILLUSTRATIVE_MULTIPLIERS.includes(multiplier) ? multiplier : 1;
  const total = Math.round(CHALLENGE_BASE_POINTS * allowed);
  return {
    base: CHALLENGE_BASE_POINTS,
    bonus: total - CHALLENGE_BASE_POINTS,
    total,
    multiplier: allowed,
    illustrative: true,
  };
}

/** Live earnings rules. Sources: savvyMultiplierConfig, subscriptionPlans, pointsEventMultipliers. */
export const LIVE_EARNINGS = Object.freeze({
  powerFloor: 1,
  coreCap: 3,
  yearlyAdditive: 0.1,
  ecosystemByApps: Object.freeze([0, 0.12, 0.35, 1]),
  doubleBase: 2,
  tripleBase: 3,
  premiumEvent: Object.freeze({ double: 2.2, triple: 3.3, bonusPct: 0.1 }),
  proEvent: Object.freeze({ double: 2.5, triple: 3.75, bonusPct: 0.25 }),
  mythicMultiplier: 3,
  mythicHours: 5,
});

export function progressionView(xp) {
  const view = deriveAccountProgression(xp);
  return {
    xp: view.lifetimeProfileXp,
    level: view.level,
    maxLevel: view.maxLevel,
    rank: view.rankName,
    rankId: view.rank.id,
    xpToNext: view.xpToNext,
    xpPercent: view.xpPercent,
    headline: view.headline,
    nextLabel: view.nextLabel,
  };
}

export function qualifyingJourneyXp(ids) {
  return JOURNEY.filter((item) => item.qualifies && ids.includes(item.id)).reduce((sum, item) => sum + item.xp, 0);
}

export function streakMarker(qualifyingCount) {
  let match = null;
  STREAK_MARKERS.forEach((marker) => {
    if (qualifyingCount >= marker.deals) match = marker;
  });
  return match;
}

export function nextRankAfter(level) {
  return ACCOUNT_RANKS.find((rank) => rank.minLevel > level) || null;
}

export function rankTransition(fromXp, toXp) {
  const from = progressionView(fromXp);
  const to = progressionView(toXp);
  const changed = from.rank !== to.rank || from.level !== to.level;
  return {
    from,
    to,
    changed,
    sentence: changed
      ? `${from.rank} Level ${from.level} → ${to.rank} Level ${to.level}`
      : `${to.rank} Level ${to.level} stayed the same`,
  };
}

export function streakSentence(qualifyingCount) {
  const count = Math.max(0, qualifyingCount);
  const noun = count === 1 ? "activity" : "activities";
  const marker = streakMarker(count);
  if (!marker) {
    return `You recorded ${count} qualifying ${noun}. The first Deal Streak marker is 3 qualifying deals for +0.05, and it has not been reached.`;
  }
  return `You recorded ${count} qualifying ${noun}. The highest Deal Streak marker reached is ${marker.deals}+ qualifying deals, which adds +${marker.additive}. A higher marker replaces a lower one. That is not a count of exactly ${marker.deals} activities.`;
}

export function comparisonOutcomes(actualXp) {
  const light = DEMO_XP_START;
  const consistent = DEMO_XP_START + qualifyingJourneyXp(JOURNEY.map((item) => item.id)) + CHALLENGE_XP;
  return [
    { id: "light", label: "Illustrative light activity", kind: "comparison", ...progressionView(light) },
    { id: "yours", label: "Your demo result", kind: "actual", ...progressionView(actualXp) },
    { id: "consistent", label: "Illustrative consistent activity", kind: "comparison", ...progressionView(consistent) },
  ];
}

export { ACCOUNT_RANKS };
