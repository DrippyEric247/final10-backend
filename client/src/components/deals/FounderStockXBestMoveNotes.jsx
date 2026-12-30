import React, { useEffect, useState } from "react";
import { compareBestMoveStockX } from "../../lib/stockxIntelligenceApi";
import { canViewFounderStockXIntelligence } from "../../lib/stockxFounderAccess";

export default function FounderStockXBestMoveNotes({ auction, buyNow, resell }) {
  const allowed = canViewFounderStockXIntelligence();
  const [comparison, setComparison] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!allowed) return undefined;
    const payload = {
      auction: auction?.item || null,
      buyNow: buyNow?.item || null,
      resell: resell?.item || null,
    };
    if (!payload.auction && !payload.buyNow && !payload.resell) return undefined;
    let stopped = false;
    compareBestMoveStockX(payload)
      .then((data) => {
        if (!stopped) setComparison(data?.comparison || null);
      })
      .catch((err) => {
        if (stopped) return;
        if (err?.response?.status === 403 || err?.response?.status === 401) return;
        setError("StockX Best Move comparison is temporarily unavailable.");
      });
    return () => {
      stopped = true;
    };
  }, [allowed, auction?.item?.itemId, buyNow?.item?.itemId, resell?.item?.itemId, auction?.item?.title, buyNow?.item?.title]);

  if (!allowed) return null;

  return (
    <div className="mt-4 rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-50" data-stockx-best-move="true">
      <p className="font-bold">Founder StockX Best Move evidence</p>
      <p className="mt-1 text-xs text-amber-100/90">
        Live StockX bids and asks are not completed sales. Profits are not guaranteed.
      </p>
      {error ? <p className="mt-2 text-xs text-rose-200">{error}</p> : null}
      {comparison ? (
        <ul className="mt-2 space-y-1 text-xs">
          <li>
            <strong>Best purchase opportunity:</strong>{" "}
            {comparison.purchaseOpportunity?.title || comparison.purchaseOpportunity?.note}
          </li>
          <li>
            <strong>Potential quick resale:</strong>{" "}
            {comparison.quickResaleOpportunity?.title || comparison.quickResaleOpportunity?.note}
            {comparison.quickResaleOpportunity?.grossSpread != null
              ? ` · gross spread ~$${comparison.quickResaleOpportunity.grossSpread}`
              : ""}
          </li>
          <li>
            <strong>Potential longer-term resale:</strong>{" "}
            {comparison.longerTermResaleOpportunity?.title || comparison.longerTermResaleOpportunity?.note}
            {comparison.longerTermResaleOpportunity?.grossSpread != null
              ? ` · gross spread ~$${comparison.longerTermResaleOpportunity.grossSpread}`
              : ""}
          </li>
        </ul>
      ) : (
        <p className="mt-2 text-xs">Checking authorized StockX evidence…</p>
      )}
    </div>
  );
}
