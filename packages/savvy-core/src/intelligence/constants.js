/** @savvy/core — Savvy Scout Deal Intelligence (shared, no I/O). */

export const DATA_ORIGINS = Object.freeze({
  LIVE_AUTHORIZED: "live_authorized",
  /** Live marketplace listing enriched from Final10 / eBay APIs (not MCP staging). */
  LIVE_LISTING_API: "live_listing_api",
  SYNTHETIC_FIXTURE: "synthetic_fixture",
  USER_CLAIM: "user_claim",
  UNKNOWN: "unknown",
});

export const CLAIM_TYPES = Object.freeze({
  VERIFIED_FACT: "verified_fact",
  ESTIMATE: "estimate",
  USER_CLAIM: "user_claim",
  UNKNOWN: "unknown",
});

export const RARITY_TIERS = Object.freeze([
  "common",
  "rare",
  "epic",
  "legendary",
  "mythic",
]);

export const RARITY_ORDER = Object.freeze({
  common: 0,
  rare: 1,
  epic: 2,
  legendary: 3,
  mythic: 4,
});

export const RARITY_COLORS = Object.freeze({
  common: { label: "Common", edge: "#c0c5ce", glow: "rgba(192,197,206,0.45)" },
  rare: { label: "Rare", edge: "#3b82f6", glow: "rgba(59,130,246,0.55)" },
  epic: { label: "Epic", edge: "#a855f7", glow: "rgba(168,85,247,0.55)" },
  legendary: { label: "Legendary", edge: "#f59e0b", glow: "rgba(245,158,11,0.6)" },
  mythic: { label: "Mythic", edge: "#d946ef", glow: "rgba(217,70,239,0.65)" },
});

export const CONFIDENCE_LEVELS = Object.freeze([
  "insufficient",
  "low",
  "medium",
  "high",
]);

export const DEFAULT_RARITY_THRESHOLDS = Object.freeze({
  /** Minimum evidence confidence index (0–1) required per tier. */
  minConfidenceForTier: {
    rare: 0.35,
    epic: 0.5,
    legendary: 0.68,
    mythic: 0.82,
  },
  /** Score bands (0–100) after evidence caps applied. */
  scoreBands: {
    common: [0, 24],
    rare: [25, 44],
    epic: [45, 62],
    legendary: [63, 78],
    mythic: [79, 100],
  },
  /** Mythic requires verified sold comps + high trust — never from retail MSRP alone. */
  mythicRequiresVerifiedSold: true,
  maxMythicWithoutSold: "epic",
});

export const INTELLIGENCE_SCHEMA_VERSION = "deal_intelligence.v1";