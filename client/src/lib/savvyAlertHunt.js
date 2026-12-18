import { buildSmartAlertPayload, trustPresetToMinConfidence } from './smartAlertWizardEngine';

export const ALERT_SEARCH_PREFERENCES = Object.freeze([
  {
    id: 'balanced',
    label: 'Balanced',
    hint: 'Relevance and buyer-protection evidence',
    trustPreset: 'balanced',
  },
  {
    id: 'trust',
    label: 'Trust',
    hint: 'Stronger seller and protection evidence',
    trustPreset: 'high',
  },
  {
    id: 'all',
    label: 'All Listings',
    hint: 'Broad matches, with risk warnings kept',
    trustPreset: 'aggressive',
  },
]);

const FILLER = new Set(['a', 'an', 'the', 'for', 'size', 'in', 'with', 'and', 'or', 'my', 'of', 'to']);

export function preferenceById(id) {
  return ALERT_SEARCH_PREFERENCES.find((row) => row.id === id) || ALERT_SEARCH_PREFERENCES[0];
}

export function preferenceFromAlert(alert) {
  const saved = alert?.context?.searchPreference;
  if (ALERT_SEARCH_PREFERENCES.some((row) => row.id === saved)) return saved;
  const preset = alert?.context?.trustPreset;
  if (preset === 'high') return 'trust';
  if (preset === 'aggressive') return 'all';
  return 'balanced';
}

function optionalMoney(value) {
  const text = String(value ?? '').trim();
  if (!text) return undefined;
  const n = Number(text);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

/** Natural language stays on the alert name. Filler words are not required in a listing title. */
export function buildHuntAlertPayload({ query, minPrice, maxPrice, preference }) {
  const phrase = String(query || '').replace(/\s+/g, ' ').trim();
  const words = phrase.split(' ').filter((word) => word && !FILLER.has(word.toLowerCase()));
  const keyword = words.join(' ') || phrase;
  const pref = preferenceById(preference);
  const min = optionalMoney(minPrice);
  const max = optionalMoney(maxPrice);
  if (min === null || max === null) {
    return { error: 'Enter a valid price, or leave it blank.' };
  }
  if (min != null && max != null && min > max) {
    return { error: 'Minimum price cannot be higher than the maximum.' };
  }
  const payload = buildSmartAlertPayload({
    keyword,
    targetMode: max != null ? 'price' : 'open',
    targetPercent: undefined,
    maxPrice: max,
    trustPreset: pref.trustPreset,
  });
  payload.name = phrase.slice(0, 120);
  payload.minPrice = min;
  payload.minConfidence = trustPresetToMinConfidence(pref.trustPreset);
  payload.context = {
    ...payload.context,
    searchPreference: pref.id,
    createdWith: 'savvy_alert_hunt_v1',
  };
  return { payload };
}

export function monitoringStatus(alert) {
  if (!alert || !alert._id) return '';
  if (!alert.isActive || alert.status === 'paused') return 'Paused';
  const minutes = Number(alert.activationEstimateMinutes);
  if (Number.isFinite(minutes) && minutes > 0) {
    return `Scheduled. First scan in about ${minutes} minute${minutes === 1 ? '' : 's'}.`;
  }
  const next = alert.nextScanAt ? new Date(alert.nextScanAt) : null;
  if (next && !Number.isNaN(next.getTime()) && next.getTime() > Date.now()) {
    return 'Monitoring. The next scan is already scheduled.';
  }
  return 'Monitoring';
}

export function moneyLabel(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return 'No limit';
  return `$${n.toLocaleString()}`;
}
