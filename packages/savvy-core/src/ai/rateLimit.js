const cooldowns = new Map();

export function markModelRateLimited(modelId, retryAfterMs = 60000) {
  const waitMs = Math.max(1000, Number(retryAfterMs) || 60000);
  cooldowns.set(modelId, Date.now() + waitMs);
}

export function isModelCoolingDown(modelId, now = Date.now()) {
  const until = cooldowns.get(modelId);
  if (!until) return false;
  if (until <= now) {
    cooldowns.delete(modelId);
    return false;
  }
  return true;
}

export function coolingModelIds(now = Date.now()) {
  return [...cooldowns.keys()].filter((modelId) => isModelCoolingDown(modelId, now));
}

export function resetModelRateLimits() {
  cooldowns.clear();
}
