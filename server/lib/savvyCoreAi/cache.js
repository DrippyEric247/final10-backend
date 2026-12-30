import crypto from "node:crypto";

export function stableCacheKey(parts) {
  return crypto.createHash("sha256").update(JSON.stringify(parts)).digest("hex");
}

export function createMemoryCache() {
  const values = new Map();
  const inflight = new Map();

  return {
    get(key) {
      const row = values.get(key);
      if (!row) return null;
      if (row.expiresAt && row.expiresAt <= Date.now()) {
        values.delete(key);
        return null;
      }
      return row.value;
    },
    set(key, value, ttlMs) {
      values.set(key, {
        value,
        expiresAt: ttlMs > 0 ? Date.now() + ttlMs : 0,
      });
    },
    getInflight(key) {
      return inflight.get(key) || null;
    },
    setInflight(key, promise) {
      inflight.set(key, promise);
      const clear = () => {
        if (inflight.get(key) === promise) inflight.delete(key);
      };
      promise.then(clear, clear);
      return promise;
    },
  };
}
