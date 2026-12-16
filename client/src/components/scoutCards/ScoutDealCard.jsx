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

export default function ScoutDealCard({ intelligence, className = "" }) {
  const [flipped, setFlipped] = useState(false);
  const hintId = useId();
  if (!intelligence) return null;

  const tier = intelligence.rarity?.tier || "common";
  const colors = RARITY_COLORS[tier] || RARITY_COLORS.common;
  const listing = intelligence.listing || {};
  const currency = listing.currency || "USD";
  const isSynthetic = intelligence.dataOrigin === DATA_ORIGINS.SYNTHETIC_FIXTURE;

  const toggle = () => setFlipped((f) => !f);

  return (
    <div className={`scout-deal-card-scene ${className}`}>
      <button
        type="button"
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
          <div
            className="scout-deal-card-image"
            style={{ backgroundImage: listing.imageUrl ? `url(${listing.imageUrl})` : undefined }}
            role="img"
            aria-label={listing.title || "Listing"}
          />
          <div className="scout-deal-card-front-body">
            <h2 className="scout-deal-card-title">{listing.title}</h2>
            <span className="scout-deal-rarity-pill">{colors.label}</span>
            {isSynthetic ? (
              <p className="text-xs text-violet-300/80 mt-2">Synthetic fixture — not a live deal.</p>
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
      </button>
    </div>
  );
}