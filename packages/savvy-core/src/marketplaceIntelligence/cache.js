export function createIntelligenceCache({ ttlMs = 5 * 60 * 1000 } = {}) {
  const store = new Map();
  const inflight = new Map();

  function get(key) {
    const row = store.get(key);
    if (!row) return null;
    if (Date.now() > row.expiresAt) {
      store.delete(key);
      return null;
    }
    return row.value;
  }

  function set(key, value, customTtl = ttlMs) {
    store.set(key, { value, expiresAt: Date.now() + customTtl });
  }

  async function remember(key, factory) {
    const cached = get(key);
    if (cached) return { value: cached, cacheHit: true, duplicatePrevented: false };
    if (inflight.has(key)) {
      const value = await inflight.get(key);
      return { value, cacheHit: false, duplicatePrevented: true };
    }
    const pending = Promise.resolve()
      .then(factory)
      .then((value) => {
        set(key, value);
        inflight.delete(key);
        return value;
      })
      .catch((err) => {
        inflight.delete(key);
        throw err;
      });
    inflight.set(key, pending);
    const value = await pending;
    return { value, cacheHit: false, duplicatePrevented: false };
  }

  return { get, set, remember, ttlMs };
}
