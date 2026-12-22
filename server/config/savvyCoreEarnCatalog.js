/**
 * Savvy Core external earn catalog.
 * Caller-supplied amounts cannot mint above these server caps.
 * Unknown reasons are rejected.
 */

const EXTERNAL_EARN_HARD_CAP = 250;

const EXTERNAL_EARN_CATALOG = Object.freeze({
  earn: 25,
  booking_complete: 50,
  match_complete: 40,
  savvytrip_earn: 50,
  savvy_core_production_proof: 50,
  savvy_core_earn: 50,
  watch_join: 5,
  watch_checkpoint: 10,
});

function normalizeEarnReason(reason) {
  return String(reason || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_:-]/g, '')
    .slice(0, 64);
}

function resolveExternalEarnCap(reason) {
  const key = normalizeEarnReason(reason);
  if (!key || !Object.prototype.hasOwnProperty.call(EXTERNAL_EARN_CATALOG, key)) {
    return { ok: false, reason: key, cap: 0, code: 'UNKNOWN_EARN_REASON' };
  }
  const cap = Math.min(EXTERNAL_EARN_HARD_CAP, EXTERNAL_EARN_CATALOG[key]);
  return { ok: true, reason: key, cap, code: null };
}

function assertExternalEarnAmount(amount, reason) {
  const savvyAmount = Math.round(Number(amount) || 0);
  const resolved = resolveExternalEarnCap(reason);
  if (!resolved.ok) {
    const err = new Error('Savvy Core earn reason is not in the server catalog.');
    err.status = 400;
    err.code = resolved.code;
    err.details = { reason: resolved.reason };
    throw err;
  }
  if (savvyAmount <= 0) {
    const err = new Error('Earn amount must be positive.');
    err.status = 400;
    err.code = 'INVALID_AMOUNT';
    throw err;
  }
  if (savvyAmount > resolved.cap) {
    const err = new Error('Earn amount exceeds the catalog cap for this reason.');
    err.status = 400;
    err.code = 'AMOUNT_CAP';
    err.details = { reason: resolved.reason, cap: resolved.cap, requested: savvyAmount };
    throw err;
  }
  return { amount: savvyAmount, reason: resolved.reason, cap: resolved.cap };
}

module.exports = {
  EXTERNAL_EARN_HARD_CAP,
  EXTERNAL_EARN_CATALOG,
  normalizeEarnReason,
  resolveExternalEarnCap,
  assertExternalEarnAmount,
};
