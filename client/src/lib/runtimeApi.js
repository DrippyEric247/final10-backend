const LOCAL_API_ORIGIN = "http://localhost:5000";
const PRODUCTION_API_ORIGIN = "https://api.final10.app";
/** Vercel beta host → Railway beta API (never production). */
const BETA_FRONTEND_HOST = "final10-beta.vercel.app";
export const BETA_DEPLOYMENT_API_ORIGIN =
  "https://final10-backend-beta-beta.up.railway.app";

const FORBIDDEN_API_HOSTS = ["api.bestbuy.com", "bestbuy.com"];

function clean(value) {
  return String(value || "")
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/api$/i, "");
}

function readConfiguredApiUrl() {
  const runtime =
    typeof window !== "undefined" ? window.__APP_CONFIG__ || {} : {};
  return clean(
    runtime.REACT_APP_API_URL ||
      runtime.VITE_API_URL ||
      runtime.apiUrl ||
      process.env.REACT_APP_API_URL ||
      process.env.VITE_API_URL ||
      process.env.REACT_APP_API_BASE
  );
}

function isLocalDevHost() {
  if (typeof window === "undefined") return false;
  const host = window.location.hostname;
  return host === "localhost" || host === "127.0.0.1";
}

function isBetaFrontendHost() {
  if (typeof window === "undefined") return false;
  return window.location.hostname === BETA_FRONTEND_HOST;
}

function isProductionApiHost(origin) {
  const host = hostnameFromOrigin(origin);
  return host === "api.final10.app";
}

/** Block beta Vercel from calling production API if env is missing or mis-set. */
function coerceApiOriginForBetaFrontend(origin) {
  if (!isBetaFrontendHost()) return origin;
  if (!origin || isProductionApiHost(origin)) {
    if (typeof console !== "undefined" && origin && isProductionApiHost(origin)) {
      console.error(
        "[Final10 API] Beta frontend cannot use production API; using Railway beta API."
      );
    }
    return BETA_DEPLOYMENT_API_ORIGIN;
  }
  return origin;
}

/**
 * Build-time API origin (no trailing slash, no `/api` suffix).
 * Falls back to localhost for local development builds.
 */
export const API_BASE_URL = clean(
  process.env.REACT_APP_API_URL ||
    process.env.VITE_API_URL ||
    process.env.REACT_APP_API_BASE ||
    (process.env.NODE_ENV === "production" ? PRODUCTION_API_ORIGIN : LOCAL_API_ORIGIN)
);

function warnMissingApiOnce() {
  if (typeof window === "undefined") return;
  if (window.__f10ApiWarned) return;
  window.__f10ApiWarned = true;
  if (process.env.NODE_ENV === "production") {
    console.warn(
      "[Final10] REACT_APP_API_URL is not set. Backend API calls are disabled until it points at your server origin (e.g. https://your-api.onrender.com)."
    );
  }
}

function hostnameFromOrigin(origin) {
  try {
    return new URL(origin).hostname.toLowerCase();
  } catch {
    return "";
  }
}

/** Reject marketplace URLs mistakenly used as Final10 API base (causes CORS status 0). */
export function assertFinal10ApiOrigin(origin) {
  const host = hostnameFromOrigin(origin);
  if (!host) return { ok: false, reason: "API origin is missing or invalid." };
  if (FORBIDDEN_API_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
    return {
      ok: false,
      reason:
        "REACT_APP_API_URL must point at the Final10 backend (e.g. your Railway API URL), not api.bestbuy.com. Best Buy calls are server-side only.",
    };
  }
  return { ok: true, host };
}

/** API server origin without `/api`. Defaults to the official API domain in production. */
export function getApiOrigin() {
  const configured = readConfiguredApiUrl();
  if (configured) {
    const origin = coerceApiOriginForBetaFrontend(configured);
    const check = assertFinal10ApiOrigin(origin);
    if (!check.ok && typeof console !== "undefined") {
      console.error(`[Final10 API] ${check.reason}`);
    }
    return origin;
  }
  if (isBetaFrontendHost()) return BETA_DEPLOYMENT_API_ORIGIN;
  if (isLocalDevHost()) return LOCAL_API_ORIGIN;
  return PRODUCTION_API_ORIGIN;
}

export function isBackendApiConfigured() {
  return Boolean(getApiOrigin());
}

function withApiSuffix(origin) {
  if (!origin) return null;
  if (origin.endsWith("/api")) return origin;
  return `${origin}/api`;
}

/**
 * Path relative to axios baseURL when baseURL is already `{host}/api`.
 * Strips a mistaken leading `/api` so callers cannot double-prefix.
 *
 * @example apiPath('savvy-core-proof/bootstrap') => '/savvy-core-proof/bootstrap'
 * @example apiPath('/api/savvy-core-proof/bootstrap') => '/savvy-core-proof/bootstrap'
 */
export function apiPath(relativePath = "") {
  let segment = String(relativePath || "").trim().replace(/^\/+/, "");
  if (/^api\/+/i.test(segment)) {
    segment = segment.replace(/^api\/+/i, "");
  }
  return segment ? `/${segment}` : "/";
}

/**
 * Full backend URL with exactly one `/api` segment.
 * Safe whether REACT_APP_API_URL is host-only or already ends with `/api`.
 */
export function composeApiUrl(relativePath = "") {
  const base = getApiBaseUrl();
  if (!base) {
    if (relativePath) warnMissingApiOnce();
    return null;
  }
  return `${base}${apiPath(relativePath)}`;
}

/** Axios/fetch API root including `/api`, or null when backend URL is not configured. */
export function getApiBaseUrl() {
  const origin = getApiOrigin();
  if (!origin) return null;
  return withApiSuffix(origin);
}

/**
 * Full URL for an API path (path should start with `/`, e.g. `/auth/login`).
 * Returns null when REACT_APP_API_URL is missing in production (never same-origin `/api` on Vercel).
 */
export function buildApiUrl(path = "") {
  const base = getApiBaseUrl();
  const suffix = String(path || "").trim();

  if (!base) {
    if (suffix) warnMissingApiOnce();
    return null;
  }

  if (!suffix) return base;
  if (suffix.startsWith("http://") || suffix.startsWith("https://")) return suffix;

  const normalized = suffix.startsWith("/") ? suffix : `/${suffix}`;
  if (normalized.startsWith("/api/")) {
    const origin = getApiOrigin();
    return origin ? `${origin}${normalized}` : null;
  }
  return `${base}${normalized}`;
}

/** POST target for client crash reports — `${REACT_APP_API_URL}/api/analytics/crash`. */
export function buildCrashReportUrl() {
  const origin = getApiOrigin();
  if (!origin) {
    warnMissingApiOnce();
    return null;
  }
  return `${origin}/api/analytics/crash`;
}

export function buildAuthUrl(action) {
  const segment = String(action || "").replace(/^\/+/, "");
  return buildApiUrl(`/auth/${segment}`);
}
