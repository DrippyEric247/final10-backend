import React, { useEffect, useMemo, useState } from 'react';
import { compareExternalOffer, fetchMarketAwareness } from '../../lib/marketAwarenessApi';

function listingSummary(item) {
  return {
    itemId: item.itemId || item.id,
    title: item.title,
    price: item.currentBidPrice ?? item.buyNowPrice ?? item.price,
    currentBidPrice: item.currentBidPrice,
    buyNowPrice: item.buyNowPrice,
    condition: item.condition,
    url: item.itemWebUrl || item.url,
    source: item.source?.platform || item.listingProvenance || 'ebay',
    listingProvenance: item.listingProvenance,
  };
}

export default function MarketAwarenessPanel({ query, category = '', items = [] }) {
  const [payload, setPayload] = useState(null);
  const [error, setError] = useState('');
  const [offer, setOffer] = useState({ marketplace: '', title: '', price: '', condition: '', url: '' });
  const [comparison, setComparison] = useState(null);
  const verifiedListings = useMemo(() => (items || []).slice(0, 8).map(listingSummary), [items]);

  useEffect(() => {
    let stopped = false;
    const q = String(query || '').trim();
    if (!q) {
      setPayload(null);
      return undefined;
    }
    fetchMarketAwareness({ query: q, category, verifiedListings })
      .then((data) => {
        if (!stopped) {
          setPayload(data);
          setError('');
        }
      })
      .catch(() => {
        if (!stopped) setError('Market awareness is temporarily unavailable.');
      });
    return () => {
      stopped = true;
    };
  }, [query, category, verifiedListings]);

  if (!String(query || '').trim()) return null;

  return (
    <section
      aria-label="Market awareness"
      style={{
        margin: '16px 0',
        padding: '16px',
        borderRadius: 16,
        border: '1px solid rgba(167,139,250,0.35)',
        background: 'rgba(15,23,42,0.72)',
        color: '#e2e8f0',
      }}
    >
      <p style={{ margin: 0, letterSpacing: '0.14em', fontSize: 11, fontWeight: 800, color: '#c4b5fd' }}>
        SAVVY SCOUT MARKET AWARENESS
      </p>
      <h2 style={{ margin: '6px 0 8px', fontSize: 20 }}>Where else to check</h2>
      <p style={{ marginTop: 0, color: '#cbd5e1', lineHeight: 1.45 }}>
        {payload?.coverageLabel || "Best Move is the best verified option within Final10's current marketplace coverage."}
      </p>
      {error ? <p style={{ color: '#fecaca' }}>{error}</p> : null}

      <div style={{ marginBottom: 14 }}>
        <h3 style={{ fontSize: 14, marginBottom: 8 }}>Verified marketplace listings</h3>
        {payload?.verifiedListings?.length ? (
          <ul style={{ margin: 0, paddingLeft: 18 }}>
            {payload.verifiedListings.slice(0, 5).map((listing) => (
              <li key={listing.itemId || listing.title}>
                eBay · {listing.title}
                {listing.price != null ? ` · $${Number(listing.price).toFixed(2)}` : ''}
                {listing.url ? (
                  <>
                    {' '}
                    <a href={listing.url} target="_blank" rel="noreferrer">View listing</a>
                  </>
                ) : null}
              </li>
            ))}
          </ul>
        ) : (
          <p style={{ margin: 0, color: '#94a3b8' }}>No verified eBay listings were attached to this check.</p>
        )}
      </div>

      <div style={{ marginBottom: 14 }}>
        <h3 style={{ fontSize: 14, marginBottom: 8 }}>General marketplace guidance</h3>
        <p style={{ marginTop: 0, color: '#94a3b8', fontSize: 13 }}>
          These are outbound search links only. Final10 has not verified prices or availability on these sites and does not claim a partnership.
        </p>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          {(payload?.suggestions || []).map((row) => (
            <li key={row.id} style={{ marginBottom: 8 }}>
              <strong>{row.name}</strong> — {row.why}{' '}
              <a href={row.outboundUrl} target="_blank" rel="noreferrer">Check {row.name}</a>
            </li>
          ))}
        </ul>
      </div>

      <form
        onSubmit={async (event) => {
          event.preventDefault();
          const result = await compareExternalOffer({
            offer: { ...offer, price: Number(offer.price) },
            verifiedListings,
          });
          setComparison(result);
        }}
        style={{ display: 'grid', gap: 8 }}
      >
        <h3 style={{ fontSize: 14, margin: 0 }}>Compare an external offer you found</h3>
        <p style={{ margin: 0, color: '#94a3b8', fontSize: 13 }}>
          Customer-submitted details are not treated as verified marketplace data.
        </p>
        <input placeholder="Marketplace name" value={offer.marketplace} onChange={(e) => setOffer({ ...offer, marketplace: e.target.value })} />
        <input placeholder="Offer title" value={offer.title} onChange={(e) => setOffer({ ...offer, title: e.target.value })} />
        <input placeholder="Price" value={offer.price} onChange={(e) => setOffer({ ...offer, price: e.target.value })} />
        <input placeholder="Condition" value={offer.condition} onChange={(e) => setOffer({ ...offer, condition: e.target.value })} />
        <input placeholder="Offer URL (optional)" value={offer.url} onChange={(e) => setOffer({ ...offer, url: e.target.value })} />
        <button type="submit">Compare with verified coverage</button>
      </form>
      {comparison ? (
        <p style={{ marginBottom: 0 }}>
          {comparison.ok
            ? comparison.comparison.note +
              (comparison.comparison.bestVerifiedPrice != null
                ? ` Best verified eBay price in this result set: $${Number(comparison.comparison.bestVerifiedPrice).toFixed(2)}.`
                : ' No verified eBay price was available for comparison.')
            : comparison.reason}
        </p>
      ) : null}
    </section>
  );
}
