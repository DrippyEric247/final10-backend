let enabled = false;
const listeners = new Set();

export function isSavvyMarketDiscoveryEnabled() {
  return enabled;
}

export function setSavvyMarketDiscoveryEnabled(value) {
  const next = value === true;
  if (next === enabled) return;
  enabled = next;
  listeners.forEach((fn) => fn());
}

export function subscribeSavvyMarketDiscovery(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
