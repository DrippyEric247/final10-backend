import React from "react";
import {
  BUYER_PROTECTION_FILTER_LABELS,
  BUYER_PROTECTION_FILTER_MODES,
} from "@savvy/core/intelligence";
import "./buyerProtection.css";

const ORDER = [
  BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS,
  BUYER_PROTECTION_FILTER_MODES.REVIEWED_OPPORTUNITIES,
  BUYER_PROTECTION_FILTER_MODES.ALL_LISTINGS,
];

const HINTS = {
  [BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS]:
    "Only listings eBay confirms for Authenticity Guarantee.",
  [BUYER_PROTECTION_FILTER_MODES.REVIEWED_OPPORTUNITIES]:
    "Full results with authentication status and Scout risk warnings.",
  [BUYER_PROTECTION_FILTER_MODES.ALL_LISTINGS]:
    "Complete market view — warnings stay visible on each card.",
};

export default function BuyerProtectionFilterBar({
  mode,
  onChange,
  recommendedMode = BUYER_PROTECTION_FILTER_MODES.REVIEWED_OPPORTUNITIES,
  emptyReason = null,
  className = "",
}) {
  const activeHint = HINTS[mode] || "";
  return (
    <div className={`bp-filter-bar ${className}`} role="region" aria-label="Buyer protection filters">
      <div className="bp-filter-bar__head">
        <span className="bp-filter-bar__title">Buyer protection</span>
        {recommendedMode === BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS ? (
          <span className="bp-filter-bar__rec">Recommended for sneakers</span>
        ) : null}
      </div>
      <div className="bp-filter-bar__modes" role="tablist" aria-label="Listing display mode">
        {ORDER.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={mode === id}
            className={`bp-filter-bar__mode ${mode === id ? "is-active" : ""}`}
            onClick={() => onChange?.(id)}
          >
            {BUYER_PROTECTION_FILTER_LABELS[id]}
          </button>
        ))}
      </div>
      {activeHint ? <p className="bp-filter-bar__hint">{activeHint}</p> : null}
      {emptyReason ? (
        <p className="bp-filter-bar__empty" role="status">
          {emptyReason}
        </p>
      ) : null}
    </div>
  );
}