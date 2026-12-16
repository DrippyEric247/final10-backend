import React, { useId, useState } from "react";
import { RARITY_COLORS, DATA_ORIGINS } from "@savvy/core/intelligence";
import "./scoutCards.css";

function money(n, currency = "USD") {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(n));
  } catch {
    return `$${Number(n)}`;
  }
}

function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${String(sec).padStart(2, "0")}s`;
}

export default function ScoutDealCard({
  intelligence,
  className = "",
  liveListing = false,
  compact = false,
}) {
  const [flipped, setFlipped] = useState(false);
  const hintId = useId();
  if (!intelligence) return null;

  const tier = intelligence.rarity?.tier || "common";
  const colors = RARITY_COLORS[tier] || RARITY_COLORS.common;
  const listing = intelligence.listing || {};
  const currency = listing.currency || "USD";
  const isSynthetic = intelligence.dataOrigin === DATA_ORIGINS.SYNTHETIC_FIXTURE;
  const isLive =
    liveListing || intelligence.dataOrigin === DATA_ORIGINS.LIVE_LISTING_API;
  const savings = intelligence.marketValues?.potentialSavings;
  const evidenceConf = intelligence.evidenceConfidence || "insufficient";

  const toggle = () => setFlipped((f) => !f);

  return (
    <div className={`scout-deal-card-scene ${compact ? "scout-deal-card-scene--compact" : ""} ${className}`}>
      <div
        role="button"
        tabIndex={0}
        className={`scout-deal-card ${flipped ? "is-flipped" : ""}`}
        onClick={toggle}
        aria-describedby={hintId}
        aria-label={flipped ? "Show card front" : "Tap to reveal stats"}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            toggle();
          }
        }}
      >
        <div
          className="scout-deal-card-face scout-deal-card-face--front"
          style={{ "--rarity-edge": colors.edge, "--rarity-glow": colors.glow }}
        >
          <span className="scout-deal-card-edge" aria-hidden />
          <span className="scout-coin-float" aria-hidden>
            S
          </span>
          <div className="scout-ebay-mark" aria-label="eBay marketplace">
            <span className="scout-ebay-mark__text">eBay</span>
          </div>
          <div
            className="scout-deal-card-image"
            style={{ backgroundImage: listing.imageUrl ? `url(${listing.imageUrl})` : undefined }}
            role="img"
            aria-label={listing.title || "Listing"}
          />
          {listing.isAuction && listing.secondsRemaining != null ? (
            <span className="scout-auction-pill">Ends {fmtTime(listing.secondsRemaining)}</span>
          ) : null}
          <div className="scout-deal-card-front-body">
            <h2 className="scout-deal-card-title">{listing.title}</h2>
            <span className="scout-deal-rarity-pill">{colors.label}</span>
            {isSynthetic ? (
              <p className="text-xs text-violet-300/80 mt-2">Synthetic fixture — not a live deal.</p>
            ) : null}
            {isLive && !isSynthetic ? (
              <p className="text-xs text-cyan-200/85 mt-2">Live eBay listing · intelligence from available Final10 signals.</p>
            ) : null}
            <p className="scout-deal-tap-hint" id={hintId}>
              Tap to Reveal Stats
            </p>
          </div>
        </div>

        <div
          className="scout-deal-card-face scout-deal-card-face--back"
          style={{ "--rarity-edge": colors.edge, "--rarity-glow": colors.glow }}
        >
          <span className="scout-deal-card-edge" aria-hidden />
          <h3 className="text-sm font-bold text-violet-100 mb-2">Scout stats</h3>
          <p className="text-[10px] uppercase tracking-wide text-violet-300/90 mb-2">
            Evidence confidence: {evidenceConf}
            <span className="text-violet-400/70"> · separate from card rarity</span>
          </p>
          {listing.listingId ? (
            <p className="text-[10px] text-slate-400 mb-1 truncate">ID {listing.listingId}</p>
          ) : null}
          <div className="scout-deal-stat-row">
            <span>Listing</span>
            <span>{money(intelligence.totalCost?.itemPrice ?? listing.price, currency)}</span>
          </div>
          <div className="scout-deal-stat-row">
            <span>Total disclosed</span>
            <span>
              {money(intelligence.totalCost?.disclosedTotal, currency)}
              {!intelligence.totalCost?.complete ? " (partial)" : ""}
            </span>
          </div>
          <div className="scout-deal-stat-row">
            <span>Verified sold range</span>
            <span>
              {intelligence.marketValues?.verifiedSoldRange
                ? `${money(intelligence.marketValues.verifiedSoldRange.low, currency)} – ${money(intelligence.marketValues.verifiedSoldRange.high, currency)}`
                : "Not available"}
            </span>
          </div>
          {savings?.amount > 0 && savings?.claimType ? (
            <div className="scout-deal-stat-row">
              <span>Potential savings</span>
              <span>
                {money(savings.amount, currency)}
                {Number.isFinite(savings.pct) ? ` (~${Math.round(savings.pct)}%)` : ""}{" "}
                <span className="text-violet-300/70">(estimate)</span>
              </span>
            </div>
          ) : (
            <div className="scout-deal-stat-row">
              <span>Potential savings</span>
              <span className="text-amber-200/90">Not shown — insufficient sold evidence</span>
            </div>
          )}
          <div className="scout-deal-stat-row">
            <span>Identity confidence</span>
            <span>{intelligence.productIdentity?.confidence || "—"}</span>
          </div>
          <div className="scout-deal-stat-row">
            <span>Seller trust</span>
            <span>{intelligence.sellerEvidence?.trustLevel || "—"}</span>
          </div>
          {(intelligence.sellerEvidence?.warnings || []).map((w) => (
            <p key={w} className="text-amber-200/90 text-xs mt-1">
              ⚠ {w}
            </p>
          ))}
          {(intelligence.marketValues?.limitations || []).map((w) => (
            <p key={w} className="text-slate-300 text-xs mt-1">
              {w}
            </p>
          ))}
          <p className="text-xs text-violet-200/90 mt-2">{intelligence.scoutInsight}</p>
          <div className="scout-deal-actions">
            {listing.sourceUrl ? (
              <a href={listing.sourceUrl} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}>
                View Deal
              </a>
            ) : null}
            <button type="button" onClick={(e) => e.stopPropagation()}>
              Save
            </button>
            <button type="button" onClick={(e) => e.stopPropagation()}>
              Why This Matters
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}