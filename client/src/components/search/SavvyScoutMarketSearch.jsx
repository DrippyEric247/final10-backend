import React, { useEffect, useMemo, useState } from 'react';
import { fetchSavvyMarketJob, reportSavvyMarketIssue, searchSavvyMarket } from '../../lib/savvyMarketApi';
import { buildItemIntelligence } from '../../lib/scoutIntelligence/itemIntelligence';
import ScoutResellCalculator from '../scoutIntelligence/ScoutResellCalculator';
import ScoutCouponBreakdown from '../scoutIntelligence/ScoutCouponBreakdown';
import {
  isActiveMarketJob,
  recallActiveMarketJob,
  rememberActiveMarketJob,
} from '../../lib/savvyMarketJobSession';
import '../../styles/SavvyScoutMarketSearch.css';

const TERMINAL = new Set(['completed', 'failed', 'unavailable']);
const POLL_MS = 2000;
const MAX_POLLS = 45;

function evidencePhrase(evidenceType) {
  if (evidenceType === 'active_asking_price') return 'provisional asking prices';
  if (evidenceType === 'verified_completed_sale') return 'verified completed sales';
  if (evidenceType === 'auction_final_sale') return 'auction final sales';
  if (evidenceType === 'historical_observation') return 'historical observations';
  return evidenceType || 'evidence';
}

function isAskingBenchmark(profile, valuation) {
  const evidenceType = profile?.evidenceType || valuation?.profiles?.fairMarket?.evidenceType;
  if (evidenceType === 'active_asking_price') return true;
  return valuation?.offerType === 'asking' || String(valuation?.method || '').includes('asking');
}

function money(value, currency) {
  if (value == null || !Number.isFinite(Number(value))) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || 'USD' }).format(Number(value));
  } catch {
    return `${value} ${currency || ''}`.trim();
  }
}

function StatusLine({ status }) {
  return (
    <p className="ssm-status" role="status">
      {status || 'Checking Savvy intelligence'}
    </p>
  );
}

function applyJobView(current, view) {
  const status = view?.job?.status;
  const finished = TERMINAL.has(status);
  return {
    ...(current || {}),
    uiStatus: view.uiStatus || view.job?.uiStatus || current?.uiStatus,
    job: view.job,
    comparison: view.comparison || current?.comparison || null,
    message: finished
      ? (status === 'completed' ? '' : (view.job?.error || current?.message || ''))
      : (current?.message || 'Research is still running.'),
  };
}

export default function SavvyScoutMarketSearch({ query }) {
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState('');
  const [note, setNote] = useState('');
  const [reportState, setReportState] = useState('');
  const [refreshNonce, setRefreshNonce] = useState(0);

  useEffect(() => {
    let stopped = false;
    let timer = null;
    let wake = null;
    const q = String(query || '').trim();
    if (!q) return undefined;
    const alive = () => !stopped;

    function wait(ms) {
      return new Promise((resolve) => {
        wake = resolve;
        timer = window.setTimeout(() => {
          wake = null;
          resolve();
        }, ms);
      });
    }

    async function follow(jobId) {
      let polls = 0;
      while (alive() && polls < MAX_POLLS) {
        polls += 1;
        try {
          const view = await fetchSavvyMarketJob(jobId);
          if (!alive()) return;
          setPayload((current) => applyJobView(current, view));
          if (!isActiveMarketJob(view.job)) {
            rememberActiveMarketJob(q, view.job);
            return;
          }
          rememberActiveMarketJob(q, view.job);
        } catch (err) {
          if (!alive()) return;
          const status = err?.response?.status;
          if (status === 401 || status === 404) {
            setError(status === 401
              ? 'Sign in to research this market. Deal search on this page is unchanged.'
              : 'That research job is no longer available.');
            return;
          }
        }
        await wait(POLL_MS);
      }
      if (alive()) {
        setError('Research is still running. Refresh this page to pick it up again.');
      }
    }

    async function run() {
      setError('');
      setReportState('');
      const saved = recallActiveMarketJob(q);
      setPayload({
        uiStatus: saved ? 'Researching new market' : 'Checking Savvy intelligence',
        comparison: null,
        job: saved ? { id: saved.jobId, status: saved.status || 'running' } : null,
        message: saved ? 'Reattached to the research job already in progress.' : '',
      });
      if (saved?.jobId) {
        rememberActiveMarketJob(q, { id: saved.jobId, status: 'running' });
      }
      try {
        const data = await searchSavvyMarket({ query: q, forceRefresh: refreshNonce > 0 });
        if (!alive()) return;
        setPayload(data);
        if (isActiveMarketJob(data.job)) {
          rememberActiveMarketJob(q, data.job);
          await follow(data.job.id);
        } else {
          rememberActiveMarketJob(q, data.job);
        }
      } catch (err) {
        if (!alive()) return;
        const status = err?.response?.status;
        if (status === 401) setError('Sign in to research this market. Deal search on this page is unchanged.');
        else if (status === 404) setError('Savvy Scout Market Discovery is disabled.');
        else if (saved?.jobId) await follow(saved.jobId);
        else setError(err?.response?.data?.message || err?.message || 'Market research could not be requested.');
      }
    }

    run();
    return () => {
      stopped = true;
      if (timer) window.clearTimeout(timer);
      if (wake) wake();
    };
  }, [query, refreshNonce]);

  const comparison = payload?.comparison;
  const entity = comparison?.entity;
  const uiStatus = payload?.job?.uiStatus || payload?.uiStatus;

  const itemIntel = useMemo(() => {
    if (!entity && !comparison) return null;
    const top = comparison?.offers?.[0];
    const fair = comparison?.valuation?.profiles?.fairMarket || comparison?.valuation;
    return buildItemIntelligence({
      listing: {
        title: entity?.canonicalName || query,
        brand: entity?.brand,
        model: entity?.model,
        buyNowPrice: top?.price,
        marketValue: fair?.estimate ?? fair?.amount,
        marketConfidence: fair?.confidence,
        marketEvidenceType: fair?.evidenceType,
        marketStats: { count: fair?.sampleSize },
      },
      entity,
    });
  }, [entity, comparison, query]);

  const retry = () => {
    setPayload(null);
    setError('');
    setRefreshNonce((value) => value + 1);
  };

  const sendReport = async () => {
    if (note.trim().length < 3) return;
    setReportState('');
    try {
      await reportSavvyMarketIssue({ query, jobId: payload?.job?.id, note: note.trim() });
      setReportState('Issue recorded without account details.');
      setNote('');
    } catch (err) {
      setReportState(err?.response?.data?.message || 'Report could not be saved.');
    }
  };

  return (
    <section className="ssm-panel" aria-label="Savvy Scout Research Market">
      <header className="ssm-head">
        <p className="ssm-kicker">Savvy Scout</p>
        <h2>Research Market</h2>
        <p className="ssm-message">Research products without an active deal — connects to Market Discovery for future refreshes.</p>
      </header>
      <StatusLine status={uiStatus} />
      {payload?.message ? <p className="ssm-message">{payload.message}</p> : null}
      {payload?.cache === 'stale' && entity?.ageLabel ? <p className="ssm-age">{entity.ageLabel}</p> : null}
      {entity?.ageLabel && payload?.cache === 'hit' ? <p className="ssm-age">{entity.ageLabel}</p> : null}
      {error ? <p className="ssm-error">{error}</p> : null}

      {entity ? (
        <div className="ssm-grid">
          <article>
            <h3>{entity.canonicalName}</h3>
            <p>{[entity.brand, entity.model, entity.category].filter(Boolean).join(' · ')}</p>
            <p>{entity.benefitNote || (entity.benefits || []).join(', ')}</p>
            {comparison?.valuation?.profiles ? (
              <div>
                {isAskingBenchmark(comparison.valuation.profiles.fairMarket, comparison.valuation) ? (
                  <p className="ssm-benchmark">Provisional asking-price benchmarks. These are not verified completed sales.</p>
                ) : null}
                {['quickSell', 'fairMarket', 'patientSeller'].map((key) => {
                  const profile = comparison.valuation.profiles[key];
                  if (!profile) return null;
                  const asking = isAskingBenchmark(profile, comparison.valuation);
                  return (
                    <p key={key}>
                      <strong>{profile.name} </strong>
                      {asking ? 'provisional asking-price benchmark ' : ''}
                      {profile.available
                        ? `${money(profile.estimate, profile.currency)} ${profile.currency || ''} · sample ${profile.sampleSize} · condition ${profile.condition || 'unspecified'} · ${evidencePhrase(profile.evidenceType)} · confidence ${profile.confidence}`
                        : (profile.reason || 'Not enough comparable evidence')}
                      {' · '}
                      {profile.estimatedSellingTime?.available
                        ? profile.estimatedSellingTime.label
                        : 'Selling time unavailable'}
                    </p>
                  );
                })}
              </div>
            ) : comparison?.valuation?.available ? (
              <p>
                <strong>{isAskingBenchmark(null, comparison.valuation) ? 'Provisional asking-price benchmark ' : 'Market value '}</strong>
                {money(comparison.valuation.estimate, comparison.valuation.currency)} {comparison.valuation.currency || ''}
                {' · '}
                sample {comparison.valuation.sampleSize}
                {isAskingBenchmark(null, comparison.valuation) ? ' · asking prices, not verified completed sales' : ''}
              </p>
            ) : (
              <p>{comparison?.valuation?.reason || 'Not enough comparable observations'}</p>
            )}
            <p>
              {comparison?.previousYear?.available
                ? `Previous-year market value ${money(comparison.previousYear.estimate, comparison.previousYear.currency)}`
                : 'Not enough historical data'}
            </p>
            <p>
              {comparison?.changeOver12Months?.available
                ? `Change over 12 months ${money(comparison.changeOver12Months.amount, comparison?.valuation?.currency)}`
                : 'Not enough historical data'}
            </p>
            <p>{comparison?.forecast?.reason}</p>
          </article>
          <article>
            <h3>Evidence</h3>
            <ul>
              {(comparison?.offers || []).map((offer) => (
                <li key={offer.id}>
                  {money(offer.price, offer.currency)} {offer.currency || ''} · {evidencePhrase(offer.evidenceType)} · condition {offer.condition || 'not stated'} · {offer.listingStatus || 'status not stated'} · {offer.seller || 'seller not stated'} ·{' '}
                  {offer.sourceUrl ? (
                    <a href={offer.sourceUrl} target="_blank" rel="noreferrer">source</a>
                  ) : (
                    'source unavailable'
                  )}
                  {' · '}
                  {offer.observedAt ? String(offer.observedAt).slice(0, 16) : 'time unavailable'}
                </li>
              ))}
            </ul>
            <p>{comparison?.evidence?.standard}</p>
          </article>
        </div>
      ) : null}

      {itemIntel ? (
        <div className="ssm-grid">
          <article className="ssm-intel">
            <h3>Item intelligence</h3>
            <p>
              <strong>Evidence: </strong>
              {itemIntel.valuation.evidenceLabel === 'insufficient_market_data'
                ? 'Insufficient market data'
                : itemIntel.valuation.evidenceLabel === 'verified_market_evidence'
                  ? 'Verified market evidence'
                  : itemIntel.valuation.evidenceLabel === 'asking_benchmark'
                    ? 'Provisional asking benchmark — not completed sales'
                    : 'Estimated market evidence'}
            </p>
            {itemIntel.smartestPriceToPay.amount != null ? (
              <p>
                <strong>Smartest price to pay: </strong>
                {money(itemIntel.smartestPriceToPay.amount, entity?.currency)}
              </p>
            ) : null}
            {itemIntel.quickSellValue != null ? (
              <p>
                <strong>Quick Sell Value: </strong>
                {money(itemIntel.quickSellValue, entity?.currency)}
              </p>
            ) : null}
            {itemIntel.holdValue != null ? (
              <p>
                <strong>Hold Value: </strong>
                {money(itemIntel.holdValue, entity?.currency)}
              </p>
            ) : null}
            {itemIntel.coupon.available ? (
              <ScoutCouponBreakdown breakdown={itemIntel.trueAcquisitionCost} />
            ) : (
              <p className="ssm-message">No verified coupon on this research snapshot.</p>
            )}
          </article>
          <article>
            <h3>Buy, Enjoy &amp; Resell</h3>
            <ul>
              {(itemIntel.resell.buyEnjoyResell.horizons || []).map((h) => (
                <li key={h.days}>
                  {h.days} days —{' '}
                  {h.display.kind === 'profit'
                    ? `Potential profit ${money(h.display.amount, entity?.currency)}`
                    : `Est. cost of ownership ${money(h.display.amount, entity?.currency)}`}
                </li>
              ))}
            </ul>
          </article>
        </div>
      ) : null}

      {entity ? (
        <ScoutResellCalculator
          listing={{
            title: entity.canonicalName,
            buyNowPrice: comparison?.offers?.[0]?.price,
          }}
          initialMarketValue={comparison?.valuation?.profiles?.fairMarket?.estimate}
        />
      ) : null}

      {comparison?.competitors?.length ? (
        <div>
          <h3>Competitors</h3>
          <ul className="ssm-list">
            {comparison.competitors.map((row) => (
              <li key={`${row.name}-${row.relationshipType}`}>
                <strong>{row.name}</strong> · {row.relationshipType.split('_').join(' ')}
                <div>{row.rationale}</div>
                {row.offers?.[0] ? (
                  <div>
                    {money(row.offers[0].price, row.offers[0].currency)} ·{' '}
                    <a href={row.offers[0].sourceUrl} target="_blank" rel="noreferrer">source</a>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {comparison?.accessories?.length ? (
        <p className="ssm-message">Related accessories are listed separately and are not treated as competitors.</p>
      ) : null}

      {(payload?.job?.warnings || []).slice(0, 4).map((warning) => (
        <p key={warning} className="ssm-message">{warning}</p>
      ))}

      <div className="ssm-actions">
        <button type="button" onClick={retry}>Retry</button>
        <label>
          Report issue
          <input value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} />
        </label>
        <button type="button" onClick={sendReport}>Send report</button>
      </div>
      {reportState ? <p className="ssm-message">{reportState}</p> : null}
    </section>
  );
}
