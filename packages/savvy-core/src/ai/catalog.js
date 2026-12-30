export const GATEWAY_BASE_URL = "https://ai-gateway.vercel.sh/v1";

export const FREE_TIER_MODELS = Object.freeze([
  {
    id: "reflection/beam-contributor",
    tier: "free",
    strengths: ["structured-output", "reasoning", "implicit-caching"],
    complexity: ["low", "medium", "high"],
    inputPerToken: 0,
    outputPerToken: 0,
    reasoningEffort: "low",
  },
  {
    id: "recursive/flint-v1.1",
    tier: "free",
    strengths: ["structured-output", "reasoning", "tool-use"],
    complexity: ["low", "medium"],
    inputPerToken: 0,
    outputPerToken: 0,
    reasoningEffort: "low",
  },
  {
    id: "nvidia/nemotron-3.5-lightning-free",
    tier: "free",
    strengths: ["structured-output", "reasoning", "implicit-caching"],
    complexity: ["medium", "high"],
    inputPerToken: 0,
    outputPerToken: 0,
    reasoningEffort: "low",
  },
]);

export const INELIGIBLE_OR_UNSUITABLE_FREE_MODELS = Object.freeze([
  {
    id: "stealth/glyph-cluster",
    reason: "Requires Pro plus purchased AI Gateway credits despite a $0 list price.",
  },
  {
    id: "scaledown/toolcall",
    reason: "Requires a non-empty tools array and cannot return ordinary JSON chat completions.",
  },
]);

export const PAID_EFFICIENT_MODELS = Object.freeze([
  {
    id: "alibaba/qwen3.7-flash",
    tier: "paid",
    strengths: ["structured-output", "reasoning", "implicit-caching"],
    complexity: ["low", "medium", "high"],
    inputPerToken: 0.00000003,
    outputPerToken: 0.00000013,
  },
  {
    id: "amazon/nova-micro",
    tier: "paid",
    strengths: ["structured-output", "tool-use"],
    complexity: ["low", "medium"],
    inputPerToken: 0.000000035,
    outputPerToken: 0.00000014,
  },
]);

export const TASK_PROFILES = Object.freeze({
  connectivity: { complexity: "low", maxTokens: 240, cacheTtlMs: 0, purposeDefault: "testing" },
  search_intent: { complexity: "low", maxTokens: 400, cacheTtlMs: 6 * 60 * 60 * 1000 },
  listing_classify: { complexity: "low", maxTokens: 400, cacheTtlMs: 12 * 60 * 60 * 1000 },
  product_identify: { complexity: "medium", maxTokens: 400, cacheTtlMs: 24 * 60 * 60 * 1000 },
  best_move_explain: { complexity: "high", maxTokens: 480, cacheTtlMs: 30 * 60 * 1000 },
});

export function listCatalogModels({ allowPaid = false } = {}) {
  return allowPaid ? [...FREE_TIER_MODELS, ...PAID_EFFICIENT_MODELS] : [...FREE_TIER_MODELS];
}

export function findCatalogModel(modelId) {
  return listCatalogModels({ allowPaid: true }).find((model) => model.id === modelId) || null;
}
