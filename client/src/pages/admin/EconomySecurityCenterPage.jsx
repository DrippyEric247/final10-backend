import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { hasAdminRole } from '../../lib/adminAccess';
import { fetchEconomySecuritySummary, scanEconomySecurityFlags } from '../../lib/api';

function formatSavvy(n) {
  return Math.round(Number(n) || 0).toLocaleString();
}

function formatUsd(n) {
  return `$${Number(n || 0).toFixed(2)}`;
}

export default function EconomySecurityCenterPage() {
  const { user, loading } = useAuth();
  const show = hasAdminRole(user);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    setBusy('load');
    setError('');
    try {
      const summary = await fetchEconomySecuritySummary();
      setData(summary);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Could not load Economy Security Center.');
    } finally {
      setBusy('');
    }
  }, []);

  const scan = async () => {
    setBusy('scan');
    setError('');
    try {
      const result = await scanEconomySecurityFlags();
      setData(result.summary || result);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Scan failed.');
    } finally {
      setBusy('');
    }
  };

  useEffect(() => {
    if (show) load();
  }, [show, load]);

  if (loading) return null;
  if (!show) return <p style={{ maxWidth: 960, margin: '96px auto' }}>Admin access is required.</p>;

  const recon = data?.reconciliation;
  const current = data?.currentVelocity || {};
  const historical = data?.historicalVelocity || {};
  const plan = data?.reconciliationPlan;
  const exposure = data?.cashbackExposure;
  const monitor = data?.monitor;

  return (
    <main style={{ maxWidth: 1120, margin: '96px auto', padding: '0 16px 48px' }}>
      <p><Link to="/dashboard/admin">Admin hub</Link></p>
      <h1>Economy Security Center</h1>
      <p>
        Monitoring only. This page flags accounts for review with transaction evidence.
        It does not ban users, confiscate points, or change balances. Cashback and StockX stay disabled.
        Automatic flagging runs in the background and does not require a manual scan.
        Early-warning watches repeated unusual ordinary earnings below the soft maximum.
        Jackpot credits are checked against original award eligibility and unique event IDs.
        Reconciliation backfill is ledger-only and never counts as newly earned Savvy.
      </p>
      <div style={{ display: 'flex', gap: 8, marginBottom: 16 }}>
        <button type="button" disabled={Boolean(busy)} onClick={load}>Refresh</button>
        <button type="button" disabled={Boolean(busy)} onClick={scan}>Run monitoring scan</button>
      </div>
      {error ? <p role="alert">{error}</p> : null}
      {recon ? (
        <>
          <section>
            <h2>Monitor status</h2>
            <ul>
              <li>Automatic flagging: {monitor?.automaticFlagging ? 'enabled' : 'disabled'}</li>
              <li>Admin scan required: {monitor?.requiresAdminScan ? 'yes' : 'no'}</li>
              <li>Last automatic or admin run: {monitor?.lastRunAt ? new Date(monitor.lastRunAt).toISOString() : 'not yet recorded'}</li>
              <li>Last trigger: {monitor?.lastTrigger || 'none'}</li>
            </ul>
          </section>

          <section>
            <h2>Wallet totals</h2>
            <ul>
              <li>Accounts: {recon.userCount}</li>
              <li>Canonical Savvy: {formatSavvy(recon.totalSavvy)}</li>
              <li>Total points issued on ledger: {formatSavvy(recon.totalIssued)}</li>
              <li>Hypothetical cashback exposure: {formatUsd(recon.hypotheticalCashbackUsd)}</li>
              <li>Ledger gap accounts: {(recon.gapAccounts || []).length} totaling {formatSavvy(recon.gapTotal)}</li>
              <li>Mirror mismatches: {(recon.mirrorMismatches || []).length}</li>
              <li>Cashback redemption: {data.cashback?.redemptionEnabled ? 'enabled' : 'disabled'}</li>
              <li>StockX integration: {data.stockxIntegrationEnabled ? 'enabled' : 'disabled'}</li>
            </ul>
          </section>

          <section>
            <h2>Earning velocity</h2>
            <table>
              <thead>
                <tr>
                  <th>Window</th>
                  <th>Average</th>
                  <th>Median</th>
                  <th>p95</th>
                  <th>p99</th>
                  <th>Historical max</th>
                  <th>Ordinary p99</th>
                  <th>Jackpot p99</th>
                  <th>Ordinary soft max</th>
                  <th>Legitimate max</th>
                </tr>
              </thead>
              <tbody>
                {['1m', '10m', '1h', '24h', '7d'].map((key) => (
                  <tr key={key}>
                    <td>{key}</td>
                    <td>{formatSavvy(historical[key]?.avg)}</td>
                    <td>{formatSavvy(historical[key]?.median)}</td>
                    <td>{formatSavvy(historical[key]?.p95)}</td>
                    <td>{formatSavvy(historical[key]?.p99)}</td>
                    <td>{formatSavvy(historical[key]?.max)}</td>
                    <td>{formatSavvy(historical[key]?.ordinary?.p99)}</td>
                    <td>{formatSavvy(historical[key]?.jackpot?.p99)}</td>
                    <td>{formatSavvy(historical[key]?.ordinarySoft || current[key]?.ordinarySoft)}</td>
                    <td>{formatSavvy(current[key]?.legitimateMax || historical[key]?.legitimateMax)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section>
            <h2>Wallet reconciliation</h2>
            <table>
              <thead>
                <tr>
                  <th>Account</th>
                  <th>Balance</th>
                  <th>Ledger</th>
                  <th>Gap</th>
                  <th>Opening</th>
                </tr>
              </thead>
              <tbody>
                {(recon.gapAccounts || []).map((row) => (
                  <tr key={row.userId}>
                    <td>{row.userId}</td>
                    <td>{formatSavvy(row.savvyPoints)}</td>
                    <td>{formatSavvy(row.ledgerSum)}</td>
                    <td>{formatSavvy(row.gap)}</td>
                    <td>{row.openingBalance == null ? 'none' : formatSavvy(row.openingBalance)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <h3>Canonical vs mirror</h3>
            <ul>
              {(recon.mirrorMismatches || []).map((row) => (
                <li key={row.userId}>
                  {row.userId}: canonical {formatSavvy(row.savvyPoints)}, mirror {formatSavvy(row.pointsBalance)}, delta {formatSavvy(row.delta)}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2>Reconciliation plan</h2>
            <p>
              Dry run only. Canonical balances stay unchanged. Production apply requires founder approval.
            </p>
            <ul>
              <li>Gap total: {formatSavvy(plan?.gapTotal)}</li>
              <li>Ledger backfill actions: {(plan?.ledgerActions || []).length}</li>
              <li>Mirror sync actions: {(plan?.mirrorActions || []).length}</li>
              <li>Requires founder approval: {plan?.requiresFounderApproval ? 'yes' : 'no'}</li>
            </ul>
            <ul>
              {(plan?.ledgerActions || []).map((action) => (
                <li key={action.idempotencyKey}>
                  {action.userId}: backfill {formatSavvy(action.amount)} with key {action.idempotencyKey}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2>Cashback exposure scenarios</h2>
            <p>Planning rate 100 Savvy Points = $1. Redemption remains disabled.</p>
            <table>
              <thead>
                <tr>
                  <th>Active users</th>
                  <th>Observed daily</th>
                  <th>Observed monthly</th>
                  <th>Engaged daily</th>
                  <th>Engaged monthly</th>
                  <th>Cap daily</th>
                  <th>Cap monthly</th>
                </tr>
              </thead>
              <tbody>
                {(exposure?.scenarios || []).map((row) => (
                  <tr key={row.activeUsers}>
                    <td>{formatSavvy(row.activeUsers)}</td>
                    <td>{formatUsd(row.currentObserved?.dailyUsdUncapped)}</td>
                    <td>{formatUsd(row.currentObserved?.monthlyUsdUncapped)}</td>
                    <td>{formatUsd(row.engagedOrdinary?.dailyUsdUncapped)}</td>
                    <td>{formatUsd(row.engagedOrdinary?.monthlyUsdUncapped)}</td>
                    <td>{formatUsd(row.policyCap?.dailyUsdCapped)}</td>
                    <td>{formatUsd(row.policyCap?.monthlyUsdCapped)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>

          <section>
            <h2>Flagged accounts</h2>
            <ul>
              {(data.flags || []).map((flag) => (
                <li key={flag.fingerprint || flag._id}>
                  {String(flag.userId)} — {flag.reason}
                  {flag.windowKey ? ` (${flag.windowKey})` : ''}
                  {flag.earned != null ? ` earned ${formatSavvy(flag.earned)}` : ''}
                  {flag.legitimateMax != null ? ` / max ${formatSavvy(flag.legitimateMax)}` : ''}
                  {(flag.evidence || []).length ? (
                    <ul>
                      {(flag.evidence || []).slice(0, 8).map((item, idx) => (
                        <li key={item.transactionId || `${flag.fingerprint}-${idx}`}>
                          {item.transactionId ? `${item.transactionId} · ` : ''}
                          {item.source || item.reason || 'evidence'}
                          {item.amount != null ? ` · ${formatSavvy(item.amount)} Savvy` : ''}
                          {item.createdAt ? ` · ${new Date(item.createdAt).toISOString()}` : ''}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              ))}
            </ul>
          </section>

          <section>
            <h2>Suspicious transactions</h2>
            <ul>
              {(data.suspiciousTransactions || []).map((tx, idx) => (
                <li key={tx.transactionId || `${tx.userId}-${idx}`}>
                  {String(tx.userId)} {tx.source || tx.reason} {tx.amount != null ? `${formatSavvy(tx.amount)} Savvy` : ''}
                  {tx.transactionId ? ` · ${tx.transactionId}` : ''}
                  {tx.createdAt ? ` · ${new Date(tx.createdAt).toISOString()}` : ''}
                </li>
              ))}
            </ul>
          </section>
        </>
      ) : (
        <p>{busy ? 'Loading…' : 'No summary loaded yet.'}</p>
      )}
    </main>
  );
}
