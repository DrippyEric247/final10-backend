/**
 * High-wow default hero searches for first Best Move onboarding.
 * Each selected category maps to recognizable products — not broad/random queries.
 */

import type { InterestId } from "./onboardingPreferences";

/** Extended keys for future onboarding categories. */
export type HeroCategoryKey =
  | InterestId
  | "travel"
  | "fitness"
  | "family"
  | "grocery";

/**
 * Ordered hero queries per category. The engine tries each query until it finds
 * a strong trusted listing, then falls back to the interest's broad query.
 */
export const categoryHeroSearchMap: Readonly<
  Record<HeroCategoryKey, readonly string[]>
> = {
  gaming: [
    "Sony PlayStation 5 console",
    "Nintendo Switch OLED",
    "Xbox Series X console",
  ],
  auto: [
    "performance cold air intake",
    "performance exhaust",
    "OBD2 scanner",
  ],
  home: ["desk chair", "modern furniture"],
  tech: [
    "NVIDIA GeForce graphics card",
    "RTX graphics card",
    "Apple MacBook",
  ],
  fashion: [
    "Supreme streetwear",
    "Off-White",
    "BAPE hoodie",
    "Nike sneakers",
  ],
  sneakers: [
    "Air Jordan 1",
    "Air Jordan 4",
    "Nike SB Dunk",
    "Travis Scott Nike",
    "Nike Dunk",
  ],
  collectibles: [
    "pokemon booster box",
    "pokemon elite trainer box",
    "charizard pokemon card",
  ],
  travel: ["carry on luggage"],
  fitness: ["adjustable dumbbells"],
  family: ["kids tablet"],
  grocery: ["bulk household essentials"],
};

const LOW_WOW_TITLE_PATTERNS: readonly RegExp[] = [
  /\barcade\s+stick\b/i,
  /\bfight\s+stick\b/i,
  /\bjoystick\s+module\b/i,
  /\breplacement\s+(part|shell|cover)\b/i,
  /\badapter\s+cable\b/i,
  /\busb\s+cable\s+only\b/i,
  /\bempty\s+box\b/i,
  /\bmanual\s+only\b/i,
  /\bfor\s+parts\b/i,
  /\bparts\s+only\b/i,
  /\bbroken\b/i,
  /\bdecal\s+only\b/i,
  /\bsticker\s+only\b/i,
  /\bcontroller\s+skin\b/i,
  /\bgame\s+case\s+only\b/i,
];

const HERO_KEYWORD_HINTS: Partial<Record<HeroCategoryKey, readonly RegExp[]>> = {
  gaming: [/playstation\s*5|\bps5\b/i, /console/i],
  auto: [/obd2|scanner|automotive|tool\s+kit/i],
  home: [/desk\s+chair|chair|furniture/i],
  tech: [/airpods|macbook|apple/i],
  fashion: [/supreme|off-white|bape|nike|streetwear|hoodie|jordan/i],
  sneakers: [/jordan|nike|dunk|sb\b|travis|yeezy|sneaker/i],
  collectibles: [/pokemon|booster|charizard|trading\s+card|elite trainer/i],
  travel: [/carry[\s-]?on|luggage/i],
  fitness: [/dumbbell/i],
  family: [/kids?\s+tablet|tablet/i],
  grocery: [/bulk|household|essentials/i],
};

export function getHeroSearchQueriesForInterest(
  interest: InterestId
): readonly string[] {
  return categoryHeroSearchMap[interest] ?? [];
}

export function isLowWowOnboardingTitle(title: string): boolean {
  const t = String(title || "").trim();
  if (t.length < 4) return true;
  return LOW_WOW_TITLE_PATTERNS.some((pat) => pat.test(t));
}

const DESIRABILITY_HINTS: readonly RegExp[] = [
  /\bair\s+jordan\b|\bjordan\s+[1-9]\b/i,
  /\bnike\s+sb\b|\btravis\s+scott\b/i,
  /\bsupreme\b|\boff[-\s]?white\b|\bbape\b/i,
  /\bplaystation\s*5\b|\bps5\b|\bxbox\s+series\b|\bswitch\s+oled\b/i,
  /\brtx\b|\bgeforce\b|\bgraphics\s+card\b/i,
  /\bpok[eé]mon\b|\bcharizard\b|\bbooster\s+box\b/i,
  /\bcold\s+air\s+intake\b|\bperformance\s+exhaust\b/i,
];

/** Demand/desirability hint only. Does not imply the listing is under market. */
export function desirabilityHintScore(title: string): number {
  const text = String(title || "");
  return DESIRABILITY_HINTS.reduce((score, pattern) => (pattern.test(text) ? score + 8 : score), 0);
}

export function titleMatchesHeroIntent(
  interest: InterestId,
  title: string
): boolean {
  const hints = HERO_KEYWORD_HINTS[interest];
  if (!hints?.length) return true;
  const t = String(title || "");
  return hints.some((pat) => pat.test(t));
}
