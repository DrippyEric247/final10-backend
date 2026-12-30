import { TASK_PROFILES } from "./catalog.js";
import { createMemoryBudgetStore } from "./budget.js";
import { createMemoryCache, stableCacheKey } from "./cache.js";
import { estimateRequestCost, selectModel } from "./modelSelect.js";
import { createChatCompletion, isGatewayConfigured, AiGatewayError } from "./gatewayClient.js";
import { parseJsonObject, guardBestMoveExplanation } from "./evidenceGuard.js";
import {
  nativeBestMoveExplanation,
  nativeClassifyListing,
  nativeIdentifyProduct,
  nativeSearchIntent,
} from "./nativeIntelligence.js";
import { redactSecrets } from "./redact.js";
import { markModelRateLimited } from "./rateLimit.js";

const defaultCache = createMemoryCache();
const defaultBudget = createMemoryBudgetStore();
const usageLog = [];

function recordUsage(entry) {
  usageLog.push(entry);
  if (usageLog.length > 500) usageLog.shift();
}

export function getAiUsageLog() {
  return usageLog.map((row) => ({ ...row }));
}

export function getAiBudgetSnapshot(store = defaultBudget) {
  return store.snapshot();
}

function systemPromptFor(task) {
  const common = "Return only JSON. Marketplace APIs are the source of factual listing and pricing information. Never invent prices, sold comps, listing IDs, or availability.";
  if (task === "product_identify") {
    return `${common} Identify brand, model, category, and productType from the provided title or query.`;
  }
  if (task === "search_intent") {
    return `${common} Extract shopper intent: brand, model, category, size, condition, maxPrice, authenticityRequired, accessoryIntent. Use the full model name, such as Air Jordan 1 rather than a bare number.`;
  }
  if (task === "listing_classify") {
    return `${common} Classify the listing as complete_product, accessory, bundle, replica, or parts.`;
  }
  if (task === "best_move_explain") {
    return `${common} Explain the Best Move using only the supplied evidence fields. Cite those facts. Return JSON with keys explanation and citedFacts. You may mention a dollar gap only when it equals the difference between two supplied evidence prices.`;
  }
  return common;
}

function nativeFor(task, input) {
  if (task === "product_identify") return nativeIdentifyProduct(input);
  if (task === "search_intent") return nativeSearchIntent(input.query || input.title || "");
  if (task === "listing_classify") return nativeClassifyListing(input);
  if (task === "best_move_explain") return nativeBestMoveExplanation(input.evidence || input);
  return { source: "savvy_native" };
}

function normalizeAiResult(task, parsed, input) {
  if (!parsed || typeof parsed !== "object") return null;
  if (task === "best_move_explain") {
    const explanation = String(parsed.explanation || parsed.text || "").trim();
    const guard = guardBestMoveExplanation(explanation, input.evidence || input);
    if (!guard.ok) return null;
    return {
      source: "ai_gateway",
      explanation,
      citedFacts: Array.isArray(parsed.citedFacts) ? parsed.citedFacts.map(String) : [],
      fabricated: false,
    };
  }
  if (task === "listing_classify") {
    const label = String(parsed.classification || parsed.label || parsed.productClass || "").toLowerCase();
    const labels = Array.isArray(parsed.labels) ? parsed.labels.map((item) => String(item).toLowerCase()) : [];
    if (label) labels.push(label);
    const accessory = Boolean(parsed.accessory) || labels.includes("accessory");
    const bundle = Boolean(parsed.bundle) || labels.includes("bundle");
    const replica = Boolean(parsed.replica) || labels.includes("replica");
    const parts = Boolean(parsed.parts) || labels.includes("parts");
    if (!labels.length && typeof parsed.completeProduct !== "boolean" && parsed.accessory == null && parsed.replica == null) {
      return null;
    }
    const completeProduct = parsed.completeProduct === true
      || labels.includes("complete_product")
      || (!accessory && !bundle && !replica && !parts && Boolean(parsed.brand || parsed.model || label === "complete_product"));
    return {
      source: "ai_gateway",
      completeProduct,
      accessory,
      bundle,
      replica,
      parts,
      labels: completeProduct && !accessory && !bundle && !replica && !parts ? ["complete_product"] : labels.filter(Boolean),
      confidence: parsed.confidence || "medium",
    };
  }
  if (task === "product_identify") {
    if (!parsed.brand && !parsed.model) return null;
    return {
      source: "ai_gateway",
      matchQuality: parsed.matchQuality || parsed.confidence || "medium",
      brand: parsed.brand || null,
      model: parsed.model || null,
      category: parsed.category || null,
      productType: parsed.productType || parsed.type || null,
      confidence: parsed.confidence || "medium",
    };
  }
  if (task === "search_intent") {
    return {
      source: "ai_gateway",
      query: parsed.query || input.query || "",
      brand: parsed.brand || null,
      model: parsed.model || null,
      category: parsed.category || null,
      productType: parsed.productType || null,
      size: parsed.size || null,
      maxPrice: parsed.maxPrice ?? parsed.budget ?? null,
      condition: parsed.condition || null,
      authenticityRequired: Boolean(parsed.authenticityRequired),
      accessoryIntent: Boolean(parsed.accessoryIntent),
    };
  }
  return { source: "ai_gateway", ...parsed };
}

export async function runAiTask(task, input = {}, options = {}) {
  const profile = TASK_PROFILES[task] || TASK_PROFILES.search_intent;
  const purpose = options.purpose || profile.purposeDefault || "operating";
  const cache = options.cache || defaultCache;
  const budget = options.budget || defaultBudget;
  const allowPaid = Boolean(options.allowPaid);
  const cacheKey = stableCacheKey({ task, input, purpose });
  const started = Date.now();

  if (profile.cacheTtlMs > 0) {
    const cached = cache.get(cacheKey);
    if (cached) {
      return { ...cached, cacheHit: true, duplicatePrevented: false };
    }
    const inflight = cache.getInflight(cacheKey);
    if (inflight) {
      const shared = await inflight;
      return { ...shared, cacheHit: false, duplicatePrevented: true };
    }
  }

  const execute = (async () => {
    const fallback = (reason, extra = {}) => {
      const native = nativeFor(task, input);
      const result = {
        ok: true,
        task,
        purpose,
        source: "savvy_native",
        fallbackReason: reason,
        cacheHit: false,
        duplicatePrevented: false,
        model: null,
        usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, costUsd: 0 },
        latencyMs: Date.now() - started,
        result: native,
        ...extra,
      };
      recordUsage({
        at: new Date().toISOString(),
        task,
        purpose,
        source: "savvy_native",
        fallbackReason: reason,
        costUsd: 0,
        latencyMs: result.latencyMs,
      });
      return result;
    };

    if (!isGatewayConfigured(options.apiKey) && !options.createChatCompletion) {
      return fallback("unconfigured");
    }

    const failedModels = [];
    let lastError = null;
    for (let attempt = 0; attempt < 3; attempt += 1) {
      const model = selectModel({ task, allowPaid, failedModels });
      if (!model) break;
      const estimatedUsd = estimateRequestCost(model, { maxTokens: profile.maxTokens });
      let reservedUsd = 0;
      try {
        const reservation = await budget.reserve({ estimatedUsd, purpose });
        reservedUsd = reservation.reservedUsd;
        const completion = await (options.createChatCompletion || createChatCompletion)({
          model: model.id,
          maxTokens: profile.maxTokens,
          temperature: 0,
          reasoningEffort: model.reasoningEffort || "low",
          apiKey: options.apiKey,
          messages: [
            { role: "system", content: systemPromptFor(task) },
            { role: "user", content: JSON.stringify(input) },
          ],
        });
        const actualUsd = Number(completion.usage?.costUsd || 0);
        await budget.settle({ reservedUsd, actualUsd, purpose });
        reservedUsd = 0;
        const parsed = parseJsonObject(completion.text);
        const normalized = normalizeAiResult(task, parsed, input);
        if (!normalized) {
          failedModels.push(model.id);
          lastError = "invalid_or_untrusted_ai_output";
          continue;
        }
        const result = {
          ok: true,
          task,
          purpose,
          source: "ai_gateway",
          fallbackReason: null,
          cacheHit: false,
          duplicatePrevented: false,
          model: completion.model || model.id,
          generationId: completion.id,
          usage: completion.usage,
          latencyMs: completion.latencyMs,
          result: normalized,
        };
        recordUsage({
          at: new Date().toISOString(),
          task,
          purpose,
          source: "ai_gateway",
          model: result.model,
          generationId: result.generationId,
          promptTokens: completion.usage.promptTokens,
          completionTokens: completion.usage.completionTokens,
          costUsd: actualUsd,
          latencyMs: completion.latencyMs,
        });
        if (profile.cacheTtlMs > 0) cache.set(cacheKey, result, profile.cacheTtlMs);
        return result;
      } catch (err) {
        if (reservedUsd) await budget.release({ reservedUsd });
        lastError = err?.code || err?.message || "ai_error";
        failedModels.push(model.id);
        if (err instanceof AiGatewayError && (err.code === "AI_BUDGET_EXCEEDED" || err.status === 402)) {
          return fallback(err.code || lastError);
        }
        if (err?.code === "AI_BUDGET_EXCEEDED") return fallback("AI_BUDGET_EXCEEDED");
        if (err instanceof AiGatewayError && err.status === 429) {
          markModelRateLimited(model.id, err.retryAfterMs || 60000);
        }
      }
    }
    return fallback(redactSecrets(lastError || "ai_unavailable"));
  })();

  if (profile.cacheTtlMs > 0) cache.setInflight(cacheKey, execute);
  return execute;
}

export async function identifyProduct(input, options) {
  return runAiTask("product_identify", input, options);
}
export async function understandSearchIntent(input, options) {
  return runAiTask("search_intent", typeof input === "string" ? { query: input } : input, options);
}
export async function classifyListing(input, options) {
  return runAiTask("listing_classify", input, options);
}
export async function explainBestMove(input, options) {
  return runAiTask("best_move_explain", input, options);
}
