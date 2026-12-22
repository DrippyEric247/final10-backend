import React, { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { isFounderAdminEmail, isSuperAdminUser } from '../../lib/adminAccess';
import {
  disconnectStockXFounder,
  fetchStockXFounderStatus,
  runStockXFounderAudit,
  startStockXFounderOauth,
} from '../../lib/api';

function yesNo(value) {
  return value ? 'yes' : 'no';
}

export default function StockXFounderAuditPage() {
  const { user, loading } = useAuth();
  const allowed = isFounderAdminEmail(user) || isSuperAdminUser(user);
  const [params] = useSearchParams();
  const [status, setStatus] = useState(null);
  const [report, setReport] = useState(null);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const callbackState = params.get('stockx');

  const load = useCallback(async () => {
    setBusy('load');
    setError('');
    try {
      const data = await fetchStockXFounderStatus();
      setStatus(data);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Could not load StockX founder status.');
    } finally {
      setBusy('');
    }
  }, []);

  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  const connect = async () => {
    setBusy('connect');
    setError('');
    try {
      const data = await startStockXFounderOauth();
      if (!data?.url) throw new Error('StockX authorization URL was not returned.');
      window.location.assign(data.url);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Could not start StockX authorization.');
      setBusy('');
    }
  };

  const audit = async () => {
    setBusy('audit');
    setError('');
    try {
      const data = await runStockXFounderAudit();
      setReport(data.report || data);
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'StockX capability audit failed.');
    } finally {
      setBusy('');
    }
  };

  const disconnect = async () => {
    setBusy('disconnect');
    setError('');
    try {
      await disconnectStockXFounder();
      setReport(null);
      await load();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || 'Could not disconnect StockX.');
      setBusy('');
    }
  };

  if (loading) return null;
  if (!allowed) {
    return <p style={{ maxWidth: 960, margin: '96px auto' }}>Founder access is required.</p>;
  }

  const capabilities = report?.capabilities || {};

  return (
    <main style={{ maxWidth: 1120, margin: '96px auto', padding: '0 16px 48px' }}>
      <p><Link to="/dashboard/admin">Admin hub</Link></p>
      <h1>StockX founder audit</h1>
      <p>
        Isolated read-only StockX capability testing. Customer-facing StockX stays disabled.
        This page does not place bids, create listings, purchase items, or archive market data.
      </p>
      {callbackState ? <p>OAuth callback: {callbackState}</p> : null}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap' }}>
        <button type="button" disabled={Boolean(busy)} onClick={load}>Refresh status</button>
        <button type="button" disabled={Boolean(busy)} onClick={connect}>Connect StockX</button>
        <button type="button" disabled={Boolean(busy)} onClick={audit}>Run read-only audit</button>
        <button type="button" disabled={Boolean(busy)} onClick={disconnect}>Disconnect</button>
      </div>
      {error ? <p role="alert">{error}</p> : null}
      {status ? (
        <section>
          <h2>Connection</h2>
          <ul>
            <li>Credentials configured: {yesNo(status.credentialsConfigured)}</li>
            <li>Client ID present: {yesNo(status.credentials?.clientIdConfigured)}</li>
            <li>Client secret present: {yesNo(status.credentials?.clientSecretConfigured)}</li>
            <li>API key present: {yesNo(status.credentials?.apiKeyConfigured)}</li>
            <li>Founder connected: {yesNo(status.connection?.connected)}</li>
            <li>Customer-facing StockX: {yesNo(status.customerFacingEnabled)}</li>
            <li>Redirect URI: {status.redirectUri}</li>
          </ul>
        </section>
      ) : null}
      {report ? (
        <section>
          <h2>Capability report</h2>
          <ul>
            <li>Catalog search: {yesNo(capabilities.catalogSearch?.accessible)}</li>
            <li>Product identification: {yesNo(capabilities.productIdentification?.accessible)}</li>
            <li>Variants: {yesNo(capabilities.variants?.accessible)}</li>
            <li>Market pricing: {yesNo(capabilities.marketPricing?.accessible)}</li>
            <li>Highest bids: {yesNo(capabilities.highestBids?.accessible)}</li>
            <li>Lowest asks: {yesNo(capabilities.lowestAsks?.accessible)}</li>
            <li>Sell Faster: {yesNo(capabilities.sellFaster?.accessible)}</li>
            <li>Earn More: {yesNo(capabilities.earnMore?.accessible)}</li>
            <li>Public historical sales: {yesNo(capabilities.historicalSales?.publicMarketSalesHistory)}</li>
            <li>Seller order history: {yesNo(capabilities.historicalSales?.sellerOrderHistoryLastSixMonths)}</li>
            <li>Category coverage: {yesNo(capabilities.categoryCoverage?.accessible)}</li>
            <li>Market data archived: {yesNo(report.archivedMarketData)}</li>
          </ul>
          {Array.isArray(report.notes) && report.notes.length ? (
            <ul>
              {report.notes.map((note) => (
                <li key={note}>{note}</li>
              ))}
            </ul>
          ) : null}
        </section>
      ) : null}
    </main>
  );
}
