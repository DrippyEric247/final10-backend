import React, { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { hasAdminRole } from '../../lib/adminAccess';
import {
  fetchSavvyMarketAdminDiagnostics,
  refreshSavvyMarketAdmin,
  setSavvyMarketAdminFlag,
} from '../../lib/savvyMarketApi';
import '../../styles/SavvyScoutMarketSearch.css';

export default function MarketDiscoveryAdminPage() {
  const { user, loading } = useAuth();
  const show = hasAdminRole(user);
  const [query, setQuery] = useState('Shure SM7B microphone');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async (nextQuery) => {
    const diagnostics = await fetchSavvyMarketAdminDiagnostics({ query: nextQuery || query });
    setData(diagnostics);
  }, [query]);

  const refresh = async () => {
    setBusy('refresh');
    setError('');
    try {
      const result = await refreshSavvyMarketAdmin({ query });
      setData((current) => ({ ...(current || {}), refresh: result }));
      await load(query);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Refresh failed.');
    } finally {
      setBusy('');
    }
  };

  const setFlag = async (enabled) => {
    setBusy('flag');
    setError('');
    try {
      const result = await setSavvyMarketAdminFlag(enabled);
      setData((current) => ({ ...(current || {}), flagResult: result }));
      await load(query);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Flag update failed.');
    } finally {
      setBusy('');
    }
  };

  if (loading) return null;
  if (!show) return <p className="ssm-panel">Admin access is required.</p>;

  const diag = data?.diagnostics;

  return (
    <main className="ssm-panel" style={{ maxWidth: 960, margin: '96px auto' }}>
      <p><Link to="/dashboard/admin">Admin hub</Link></p>
      <h1>Market Discovery test panel</h1>
      <p>Beta and local hosts only. This does not deploy the feature.</p>
      <label>
        Submitted query
        <input value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div className="ssm-actions">
        <button type="button" onClick={() => load(query).catch((err) => setError(err?.message || 'Load failed.'))}>Load diagnostics</button>
        <button type="button" disabled={busy === 'refresh'} onClick={refresh}>Manual refresh</button>
        <button type="button" disabled={busy === 'flag'} onClick={() => setFlag(true)}>Enable for this process</button>
        <button type="button" disabled={busy === 'flag'} onClick={() => setFlag(false)}>Disable for this process</button>
      </div>
      {error ? <p className="ssm-error">{error}</p> : null}
      {diag ? (
        <ul>
          <li>Normalized subject: {diag.normalized?.normalizedSubject || '—'}</li>
          <li>Database: {diag.cache}</li>
          <li>Research job ID: {diag.job?.id || data?.refresh?.job?.id || '—'}</li>
          <li>Live provider: {data?.provider?.message} {data?.provider?.id || ''}</li>
          <li>Discovered entities: {diag.discoveredEntities ?? '—'}</li>
          <li>Competitors: {diag.competitors}</li>
          <li>Evidence count: {diag.evidenceCount}</li>
          <li>Last refresh: {diag.lastRefresh || '—'}</li>
          <li>Next scheduled refresh: {diag.nextScheduledRefresh || '—'}</li>
          <li>Errors: {(diag.errors || []).join('; ') || 'none'}</li>
          <li>Warnings: {(diag.warnings || []).join(' ') || 'none'}</li>
        </ul>
      ) : null}
    </main>
  );
}
