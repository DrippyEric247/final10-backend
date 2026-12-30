import React, { useEffect, useState } from "react";
import { matchListingToStockX } from "../../lib/stockxIntelligenceApi";
import { canViewFounderStockXIntelligence } from "../../lib/stockxFounderAccess";

function money(value, currency = "USD") {
  if (value == null || !Number.isFinite(Number(value))) return "—";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(value));
  } catch {
    return `$${Number(value)}`;
  }
}

function stop(e) {
  e.stopPropagation();
}

export default function StockXMarketIntelligenceSection({ listing, flipped }) {
  const allowed = canViewFounderStockXIntelligence();
  const [state, setState] = useState({ loading: false, error: null, intelligence: null });

  useEffect(() => {
    if (!allowed || !flipped || !listing?.title) return undefined;
    let stopped = false;
    setState({ loading: true, error: null, intelligence: null });
    matchListingToStockX({
      listingId: listing.listingId,
      title: listing.title,
      price: listing.price,
      currency: listing.currency,
      condition: listing.condition,
      size: listing.size,
      shippingCost: listing.shippingCost,
      freeShipping: listing.freeShipping,
      sourceUrl: listing.sourceUrl,
      shortDescription: listing.shortDescription,
      category: listing.category,
    })
      .then((payload) => {
        if (stopped) return;
        setState({ loading: false, error: null, intelligence: payload?.intelligence || null });
      })
      .catch((err) => {
        if (stopped) return;
        const status = err?.response?.status;
        setState({
          loading: false,
          error: status === 403 || status === 401 ? null : "StockX market intelligence is temporarily unavailable.",
          intelligence: null,
        });
      });
    return () => {
      stopped = true;
    };
  }, [allowed, flipped, listing?.listingId, listing?.title, listing?.price, listing?.size]);

  if (!allowed) return null;

  const intel = state.intelligence;
  const currency = intel?.spread?.currency || listing?.currency || "USD";
  const market = intel?.market;

  return (
    <section className="scout-back-section" aria-label="StockX Market Intelligence" data-stockx-founder="true">
      <h3>StockX Market Intelligence</h3>
      <p className="scout-back-muted">Founder testing only. Highest bid and lowest ask are live quotes, not completed sales.</p>
      {state.loading ? <p className="scout-back-muted">Loading authorized StockX market data…</p> : null}
      {state.error ? <p className="scout-back-warn">{state.error}</p> : null}
      {intel && !intel.matched ? (
        <p className="scout-back-muted">
          No confident StockX match ({intel.reason || "unmatched"}). Uncertain matches are not forced.
        </p>
      ) : null}
      {intel?.matched ? (
        <>
          <div className="scout-stat">
            <span>Current eBay price</span>
            <span>{money(listing.price, currency)}</span>
          </div>
          <div className="scout-stat">
            <span>StockX product</span>
            <span>{[intel.product?.brand, intel.product?.title].filter(Boolean).join(" · ") || "Matched"}</span>
          </div>
          <div className="scout-stat">
            <span>Style ID</span>
            <span>{intel.product?.styleId || intel.identity?.styleId || "—"}</span>
          </div>
          <div className="scout-stat">
            <span>Variant / size</span>
            <span>{intel.variant?.size || intel.identity?.size || "Not confirmed"}</span>
          </div>
          <div className="scout-stat">
            <span>Highest bid</span>
            <span>{money(market?.highestBidAmount, currency)}</span>
          </div>
          <div className="scout-stat">
            <span>Lowest ask</span>
            <span>{money(market?.lowestAskAmount, currency)}</span>
          </div>
          {market?.sellFasterAmount != null ? (
            <div className="scout-stat">
              <span>Sell Faster</span>
              <span>{money(market.sellFasterAmount, currency)}</span>
            </div>
          ) : null}
          {market?.earnMoreAmount != null ? (
            <div className="scout-stat">
              <span>Earn More</span>
              <span>{money(market.earnMoreAmount, currency)}</span>
            </div>
          ) : null}
          <div className="scout-stat">
            <span>Estimated acquisition</span>
            <span>
              {money(intel.spread?.acquisition?.total, currency)}
              {intel.spread?.acquisition?.complete ? "" : " (partial)"}
            </span>
          </div>
          <div className="scout-stat">
            <span>Quick resale spread</span>
            <span>{money(intel.spread?.quickResale?.grossSpread, currency)}</span>
          </div>
          <div className="scout-stat">
            <span>Longer-term spread</span>
            <span>{money(intel.spread?.longerTermResale?.grossSpread, currency)}</span>
          </div>
          <div className="scout-stat">
            <span>Est. net vs bid</span>
            <span>
              {intel.spread?.quickResale?.estimatedNetProfit != null
                ? money(intel.spread.quickResale.estimatedNetProfit, currency)
                : "Insufficient fee/shipping evidence"}
            </span>
          </div>
          <div className="scout-stat">
            <span>Match confidence</span>
            <span>{intel.confidence || "unknown"}</span>
          </div>
          <div className="scout-stat">
            <span>Data freshness</span>
            <span>{intel.freshness?.retrievedAt ? new Date(intel.freshness.retrievedAt).toLocaleString() : "unknown"}</span>
          </div>
          {(intel.risks || []).map((risk) => (
            <p key={risk} className="scout-back-warn">
              {risk}
            </p>
          ))}
          <p className="scout-back-muted">{intel.attribution}</p>
          {intel.productLink ? (
            <p className="scout-back-muted">
              <a href={intel.productLink} target="_blank" rel="noreferrer" onClick={stop}>
                View on StockX
              </a>
            </p>
          ) : null}
          {intel.ebayLink ? (
            <p className="scout-back-muted">
              <a href={intel.ebayLink} target="_blank" rel="noreferrer" onClick={stop}>
                View eBay listing
              </a>
            </p>
          ) : null}
        </>
      ) : null}
    </section>
  );
}
