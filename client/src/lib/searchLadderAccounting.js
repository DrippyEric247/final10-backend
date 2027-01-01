/**
 * One user hunt counts as one standard search.
 * Internal ladder stages share the hunt id and must not add customer search charges.
 */

const hunts = new Map();

export function beginHuntSearchAccounting(huntId) {
  const id = String(huntId || '').trim();
  if (!id) return { huntId: '', searchCount: 1, ladderRequests: 0 };
  const existing = hunts.get(id);
  if (existing) return { ...existing };
  const row = { huntId: id, searchCount: 1, ladderRequests: 0 };
  hunts.set(id, row);
  return { ...row };
}

export function recordHuntLadderRequest(huntId) {
  const started = beginHuntSearchAccounting(huntId);
  const row = hunts.get(started.huntId) || started;
  row.ladderRequests += 1;
  if (started.huntId) hunts.set(started.huntId, row);
  return { huntId: row.huntId, searchCount: 1, ladderRequests: row.ladderRequests };
}

export function readHuntSearchAccounting(huntId) {
  const id = String(huntId || '').trim();
  const row = hunts.get(id);
  if (!row) return { huntId: id, searchCount: 0, ladderRequests: 0 };
  return { ...row, searchCount: 1 };
}

export function resetHuntSearchAccountingForTests() {
  hunts.clear();
}
