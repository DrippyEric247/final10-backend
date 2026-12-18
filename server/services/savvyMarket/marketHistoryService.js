/**
 * Historical snapshots are append-only.
 * A year-ago value is returned only when a stored snapshot falls in that window.
 */

const YEAR_MS = 365 * 24 * 60 * 60 * 1000;
const WINDOW_MS = 45 * 24 * 60 * 60 * 1000;

function previousYearSnapshot(snapshots, now = new Date()) {
  const target = now.getTime() - YEAR_MS;
  const candidates = (snapshots || [])
    .map((row) => ({ row, time: new Date(row.createdAt).getTime() }))
    .filter((item) => Number.isFinite(item.time))
    .filter((item) => Math.abs(item.time - target) <= WINDOW_MS)
    .sort((a, b) => Math.abs(a.time - target) - Math.abs(b.time - target));

  if (!candidates.length) {
    return {
      available: false,
      label: 'Not enough historical data',
      change: null,
      snapshot: null,
    };
  }
  return {
    available: true,
    label: 'Previous-year market value',
    snapshot: candidates[0].row,
    change: null,
  };
}

function changeOverTwelveMonths(currentEstimate, previous) {
  if (!previous?.available || !Number.isFinite(Number(currentEstimate))) {
    return { available: false, label: 'Not enough historical data', amount: null, percent: null };
  }
  const before = Number(previous.snapshot.estimate);
  if (!Number.isFinite(before)) {
    return { available: false, label: 'Not enough historical data', amount: null, percent: null };
  }
  const amount = Math.round((Number(currentEstimate) - before) * 100) / 100;
  const percent = before === 0 ? null : Math.round((amount / before) * 1000) / 10;
  return {
    available: true,
    label: 'Change over 12 months',
    amount,
    percent,
    basis: 'stored_snapshots',
  };
}

module.exports = {
  previousYearSnapshot,
  changeOverTwelveMonths,
  YEAR_MS,
};
