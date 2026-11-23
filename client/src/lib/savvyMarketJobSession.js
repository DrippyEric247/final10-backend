/**
 * Remembers the in-flight Market Discovery job for the current browser tab.
 * A refresh can reattach to that job instead of looking idle.
 */

const STORAGE_KEY = 'f10_savvy_market_active_job_v1';
const TERMINAL = new Set(['completed', 'failed', 'unavailable']);

function storage() {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

export function rememberActiveMarketJob(query, job) {
  const store = storage();
  if (!store) return;
  const q = String(query || '').trim();
  if (!q || !job?.id || TERMINAL.has(job.status)) {
    const current = recallActiveMarketJob(q);
    if (current && current.query === q) store.removeItem(STORAGE_KEY);
    return;
  }
  store.setItem(STORAGE_KEY, JSON.stringify({ query: q, jobId: String(job.id), status: job.status }));
}

export function recallActiveMarketJob(query) {
  const store = storage();
  if (!store) return null;
  const q = String(query || '').trim();
  if (!q) return null;
  try {
    const parsed = JSON.parse(store.getItem(STORAGE_KEY) || 'null');
    if (!parsed || parsed.query !== q || !parsed.jobId) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function isActiveMarketJob(job) {
  return Boolean(job?.id) && !TERMINAL.has(job.status);
}
