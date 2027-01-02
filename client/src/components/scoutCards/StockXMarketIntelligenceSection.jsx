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

function unmatchedCopy(intel) {
  const reason = intel?.reason || "unmatched";
  if (reason === "stockx_not_connected") return "StockX is not connected for founder testing.";
  if (reason === "stockx_not_configured") return "StockX founder credentials are unavailable.";
  if (reason === "rate_limited") return "StockX lookup is rate limited. Try this card again shortly.";
  if (reason === "stockx_search_failed" || reason === "stockx_variants_failed" || reason === "stockx_market_failed") {
    return "StockX lookup failed for this card. Quotes were not attached.";
  }
  return `No confident StockX match (${reason}). Uncertain matches are not forced.`;
}

function variantCopy(intel) {
  const reason = intel?.reason || intel?.identity?.sizeReason || "variant_unconfirmed";
  if (reason === "size_required" || reason === "size_missing") {
    return "Variant / size not confirmed. A size-specific quote was not attached.";
  }
  if (reason === "ambiguous_multi_size" || reason === "ambiguous_dual_size_system" || reason === "size_ambiguous") {
    return "This listing has more than one size. Select a single size on eBay before a StockX quote can be attached.";
  }
  if (reason === "size_system_unconfirmed") {
    return "Size system (men/women/youth) was not confirmed, so another size's quote was not used.";
  }
  if (reason === "ambiguous_conflicting_size") {
    return "Listing size evidence conflicts, so a size-specific quote was not attached.";
  }
  if (reason === "size_mismatch") {
    return "The confirmed listing size did not match a StockX variant. Other sizes were not used.";
  }
  if (reason === "rate_limited") return "StockX lookup is rate limited. Quotes were not attached.";
  return "Variant / size not confirmed. Live bid/ask quotes were not attached.";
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
      aspects: listing.aspects,
      brand: listing.brand,
      model: listing.model,
      isAuction: listing.isAuction,
      isCurrentBid: listing.isCurrentBid,
      currentBidPrice: listing.currentBidPrice,
    })
      .then((payload) => {
        if (stopped) return;
        setState({ loading: false, error: null, intelligence: payload?.intelligence || null });
      })
      .catch((err) => {
        if (stopped) return;
        const status = err?.response?.status;
        const code = err?.response?.data?.code;
        setState({
          loading: false,
          error:
            status === 403 || status === 401
              ? null
              : status === 429 || code === "STOCKX_INTELLIGENCE_RATE_LIMITED"
                ? "StockX lookup is rate limited. Try this card again shortly."
                : "StockX market intelligence is temporarily unavailable.",
          intelligence: null,
        });
      });
    return () => {
      stopped = true;
    };
  }, [allowed, flipped, listing]);

  if (!allowed) return null;

  const intel = state.intelligence;
  const currency = intel?.spread?.currency || listing?.currency || "USD";
  const market = intel?.market;
  const variantConfirmed = Boolean(intel?.variantMatched && intel?.variant);
  const showQuotes = Boolean(variantConfirmed && market);

  return (
    <section className="scout-back-section" aria-label="StockX Market Intelligence" data-stockx-founder="true">
      <h3>StockX Market Intelligence</h3>
      <p className="scout-back-muted">Founder testing only. Highest bid and lowest ask are live quotes, not completed sales.</p>
      {state.loading ? <p className="scout-back-muted">Loading authorized StockX market data…</p> : null}
      {state.error ? <p className="scout-back-warn">{state.error}</p> : null}
      {intel && !intel.matched ? <p className="scout-back-muted">{unmatchedCopy(intel)}</p> : null}
      {intel?.matched ? (
        <>
          <div className="scout-stat">
            <span>{listing.isAuction || listing.isCurrentBid ? "Current auction bid" : "Current eBay price"}</span>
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
            <span>{variantConfirmed ? intel.variant?.size || intel.identity?.size : "Not confirmed"}</span>
          </div>
          {!variantConfirmed ? <p className="scout-back-warn">{variantCopy(intel)}</p> : null}
          {showQuotes ? (
            <>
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
            </>
          ) : variantConfirmed && !market ? (
            <p className="scout-back-muted">
              {intel.reason === "rate_limited"
                ? "StockX lookup is rate limited. Quotes were not attached."
                : "StockX quotes are unavailable for this confirmed variant."}
            </p>
          ) : null}
          <div className="scout-stat">
            <span>{intel.spread?.auctionBidOnly ? "Current bid total" : "Estimated acquisition"}</span>
            <span>
              {money(intel.spread?.acquisition?.total, currency)}
              {intel.spread?.auctionBidOnly
                ? " (auction bid, not final cost)"
                : intel.spread?.acquisition?.complete
                  ? ""
                  : " (partial)"}
            </span>
          </div>
          {intel.spread?.hypothetical ? (
            <p className="scout-back-warn">
              Spreads are hypothetical. {intel.spread?.auctionBidOnly
                ? "An auction bid is not a final acquisition cost."
                : "This listing is not confirmed comparable to StockX new/deadstock quotes."}{" "}
              No actionable net estimate is shown.
            </p>
          ) : (
            <>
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
                    : "Insufficient fee/shipping/condition evidence"}
                </span>
              </div>
            </>
          )}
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
