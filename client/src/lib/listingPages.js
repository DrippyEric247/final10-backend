export function mergeListingPages(existing, incoming, keyFn) {
  const seen = new Set();
  const merged = [];
  const add = (item) => {
    if (!item || typeof item !== 'object') return;
    const key = String(keyFn(item) || '').trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    merged.push(item);
  };
  (Array.isArray(existing) ? existing : []).forEach(add);
  (Array.isArray(incoming) ? incoming : []).forEach(add);
  return merged;
}
