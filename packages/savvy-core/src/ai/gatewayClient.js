import { GATEWAY_BASE_URL } from "./catalog.js";
import { redactSecrets } from "./redact.js";

export class AiGatewayError extends Error {
  constructor(message, { status = 500, code = "AI_GATEWAY_ERROR", retryable = false } = {}) {
    super(redactSecrets(message));
    this.name = "AiGatewayError";
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

function readApiKey(explicitKey) {
  return String(explicitKey || process.env.AI_GATEWAY_API_KEY || "").trim();
}

export function isGatewayConfigured(explicitKey) {
  return Boolean(readApiKey(explicitKey));
}

async function gatewayFetch(path, { method = "GET", body, apiKey, timeoutMs = 20000 } = {}) {
  const key = readApiKey(apiKey);
  if (!key) {
    throw new AiGatewayError("AI Gateway is not configured", { status: 503, code: "AI_GATEWAY_UNCONFIGURED" });
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${GATEWAY_BASE_URL}${path}`, {
      method,
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: redactSecrets(text).slice(0, 300) };
    }
    if (!res.ok) {
      const retryable = res.status === 429 || res.status >= 500;
      const code =
        res.status === 401 ? "AI_GATEWAY_UNAUTHORIZED"
          : res.status === 402 ? "AI_GATEWAY_PAYMENT_REQUIRED"
            : res.status === 403 ? "AI_GATEWAY_FORBIDDEN"
              : res.status === 429 ? "AI_GATEWAY_RATE_LIMITED"
                : "AI_GATEWAY_HTTP_ERROR";
      const error = new AiGatewayError(json?.error?.message || `AI Gateway HTTP ${res.status}`, {
        status: res.status,
        code,
        retryable,
      });
      error.retryAfterMs = parseRetryAfterMs(res.headers.get("retry-after"));
      throw error;
    }
    return json;
  } catch (err) {
    if (err instanceof AiGatewayError) throw err;
    const aborted = err?.name === "AbortError";
    throw new AiGatewayError(aborted ? "AI Gateway request timed out" : err.message || "AI Gateway request failed", {
      status: aborted ? 504 : 502,
      code: aborted ? "AI_GATEWAY_TIMEOUT" : "AI_GATEWAY_NETWORK",
      retryable: true,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function fetchGatewayCredits(options = {}) {
  return gatewayFetch("/credits", options);
}

export async function fetchGatewayModels(options = {}) {
  return gatewayFetch("/models", { ...options, apiKey: options.apiKey });
}

function parseRetryAfterMs(header) {
  if (!header) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1000;
  const date = Date.parse(header);
  if (Number.isNaN(date)) return null;
  return Math.max(0, date - Date.now());
}

function extractMessageText(message = {}) {
  const content = message.content;
  if (typeof content === "string" && content.trim()) return content;
  if (Array.isArray(content)) {
    const joined = content.map((part) => (typeof part === "string" ? part : part?.text || "")).join("");
    if (joined.trim()) return joined;
  }
  return String(message.reasoning || message.reasoning_content || "");
}

export async function createChatCompletion({
  model,
  messages,
  maxTokens = 400,
  temperature = 0,
  reasoningEffort = "low",
  apiKey,
  timeoutMs = 30000,
} = {}) {
  const started = Date.now();
  const json = await gatewayFetch("/chat/completions", {
    method: "POST",
    apiKey,
    timeoutMs,
    body: {
      model,
      messages,
      max_tokens: maxTokens,
      temperature,
      reasoning_effort: reasoningEffort,
    },
  });
  const latencyMs = Date.now() - started;
  const message = json?.choices?.[0]?.message || {};
  const usage = json?.usage || {};
  return {
    id: json?.id || json?.generationId || null,
    model: json?.model || model,
    text: extractMessageText(message),
    usage: {
      promptTokens: Number(usage.prompt_tokens || 0),
      completionTokens: Number(usage.completion_tokens || 0),
      totalTokens: Number(usage.total_tokens || 0),
      reasoningTokens: Number(usage.completion_tokens_details?.reasoning_tokens || 0),
      cachedTokens: Number(usage.prompt_tokens_details?.cached_tokens || 0),
      costUsd: Number(usage.cost ?? usage.market_cost ?? 0) || 0,
    },
    latencyMs,
    rawFinishReason: json?.choices?.[0]?.finish_reason || null,
  };
}
