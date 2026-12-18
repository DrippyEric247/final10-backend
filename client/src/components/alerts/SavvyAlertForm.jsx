import React, { useEffect, useState } from 'react';
import { createSavvyAlert } from '../../lib/savvyAlerts';
import { updateAlert } from '../../lib/api';
import {
  ALERT_SEARCH_PREFERENCES,
  buildHuntAlertPayload,
  moneyLabel,
  monitoringStatus,
  preferenceById,
  preferenceFromAlert,
} from '../../lib/savvyAlertHunt';
import { getAlertCreationCapabilities } from '../../lib/alertTierPermissions';
import mascot from '../../assets/savvy-scout-mascot.png';

const SUCCESS_COPY = "Your hunt is set! When Savvy Scout finds a matching opportunity, we'll send it directly to your email.";

function confirmedAlert(result) {
  return Boolean(result && result._id && (result.isActive != null || result.eligibleAt || result.status));
}

export default function SavvyAlertForm({ editingAlert, onDoneEdit, onCreated, activeAlertCount = 0 }) {
  const caps = getAlertCreationCapabilities();
  const [query, setQuery] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [preference, setPreference] = useState('balanced');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [confirmationKind, setConfirmationKind] = useState('create');

  useEffect(() => {
    if (!editingAlert) return;
    const text = editingAlert.keywords?.length
      ? editingAlert.keywords.join(' ')
      : String(editingAlert.name || '');
    setQuery(text);
    setMinPrice(editingAlert.minPrice != null ? String(editingAlert.minPrice) : '');
    setMaxPrice(editingAlert.maxPrice != null ? String(editingAlert.maxPrice) : '');
    setPreference(preferenceFromAlert(editingAlert));
    setConfirmation(null);
    setError('');
  }, [editingAlert]);

  const atCap = !editingAlert && Number.isFinite(caps.alertsMax) && activeAlertCount >= caps.alertsMax;

  const submit = async (event) => {
    event.preventDefault();
    setError('');
    setConfirmation(null);
    if (!query.trim()) {
      setError('Tell Savvy what you are looking for.');
      return;
    }
    const built = buildHuntAlertPayload({ query, minPrice, maxPrice, preference });
    if (built.error) {
      setError(built.error);
      return;
    }
    setSaving(true);
    try {
      const saved = editingAlert
        ? await updateAlert(editingAlert._id, built.payload)
        : await createSavvyAlert(built.payload);
      if (!confirmedAlert(saved)) {
        setError('The alert was not confirmed by the server. Check My Active Alerts before relying on it.');
        return;
      }
      setConfirmationKind(editingAlert ? 'update' : 'create');
      setConfirmation(saved);
      if (!editingAlert) {
        setQuery('');
        setMinPrice('');
        setMaxPrice('');
        setPreference('balanced');
      }
      if (onCreated) await onCreated();
      if (editingAlert && onDoneEdit) onDoneEdit();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'The alert could not be saved.');
    } finally {
      setSaving(false);
    }
  };

  const pref = preferenceById(confirmation?.context?.searchPreference || preference);

  return (
    <form className="savvy-alert__form" onSubmit={submit}>
      <img src={mascot} alt="" className="savvy-alert__scout" />
      <label className="savvy-alert__field">
        <span>What are you looking for?</span>
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Jordan 4 size 10, PS5 disc, Rolex Submariner"
          maxLength={120}
        />
      </label>
      <div className="savvy-alert__prices">
        <label className="savvy-alert__field">
          <span>Minimum price, optional</span>
          <input inputMode="decimal" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} placeholder="No minimum" />
        </label>
        <label className="savvy-alert__field">
          <span>Maximum price, optional</span>
          <input inputMode="decimal" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder="No maximum" />
        </label>
      </div>
      <fieldset className="savvy-alert__prefs">
        <legend>How should Savvy Scout search?</legend>
        {ALERT_SEARCH_PREFERENCES.map((option) => (
          <label key={option.id} className={preference === option.id ? 'is-selected' : ''}>
            <input
              type="radio"
              name="alert-search-preference"
              value={option.id}
              checked={preference === option.id}
              onChange={() => setPreference(option.id)}
            />
            <strong>{option.label}</strong>
            <span>{option.hint}</span>
          </label>
        ))}
      </fieldset>
      {atCap ? <p className="savvy-alert__error">This plan has reached its alert limit.</p> : null}
      {error ? <p className="savvy-alert__error" role="alert">{error}</p> : null}
      <button type="submit" className="savvy-alert__set" disabled={saving || atCap}>
        {saving ? 'Saving…' : editingAlert ? 'Update alert' : 'Set Alert'}
      </button>
      {confirmation ? (
        <div className="savvy-alert__confirm" role="status">
          <p>{confirmationKind === 'update' ? 'Your hunt was updated.' : SUCCESS_COPY}</p>
          <ul>
            <li>Target: {confirmation.name || confirmation.keywords?.join(' ')}</li>
            <li>Budget: {moneyLabel(confirmation.minPrice)} to {moneyLabel(confirmation.maxPrice)}</li>
            <li>Search: {pref.label}</li>
            <li>Monitoring: {monitoringStatus(confirmation)}</li>
            {confirmation.speedLabel ? <li>Scan speed: {confirmation.speedLabel}</li> : null}
          </ul>
        </div>
      ) : null}
    </form>
  );
}
