const STORAGE_KEY = "f10_auth_return_to";

export function safeReturnPath(raw) {
  const value = String(raw || "").trim();
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  if (value.startsWith("/login") || value.startsWith("/register")) return null;
  return value;
}

export function rememberReturnPath(raw) {
  const path = safeReturnPath(raw);
  if (!path) return null;
  try {
    sessionStorage.setItem(STORAGE_KEY, path);
  } catch {
    /* ignore */
  }
  return path;
}

export function readReturnPath(location) {
  const fromState = safeReturnPath(location?.state?.returnTo);
  if (fromState) return fromState;
  try {
    const params = new URLSearchParams(location?.search || "");
    const fromQuery = safeReturnPath(params.get("next"));
    if (fromQuery) return fromQuery;
  } catch {
    /* ignore */
  }
  try {
    return safeReturnPath(sessionStorage.getItem(STORAGE_KEY));
  } catch {
    return null;
  }
}

export function clearReturnPath() {
  try {
    sessionStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
