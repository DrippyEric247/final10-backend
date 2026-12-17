import React, { useMemo, useState } from 'react';
import { analyzeQuickFlip } from '../../lib/scoutIntelligence/resellIntelligence';
import { computeCouponAcquisition } from '../../lib/scoutIntelligence/couponAcquisition';
import { CHANNELS } from '../../lib/scoutIntelligence/marketplaceProceeds';

function money(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `$${Math.round(n).toLocaleString('en-US')}`;
}

export default function ScoutResellCalculator({ listing = null, initialMarketValue = null }) {
  const [purchasePrice, setPurchasePrice] = useState(
    Number(listing?.buyNowPrice ?? listing?.price) || 0
  );
  const [resalePrice, setResalePrice] = useState(Number(initialMarketValue) || 0);
  const [channelId, setChannelId] = useState('ebay');
  const [shippingIn, setShippingIn] = useState(Number(listing?.shippingCost) || 0);
  const [shippingOut, setShippingOut] = useState(12);
  const [feesExtra, setFeesExtra] = useState(0);

  const result = useMemo(() => {
    computeCouponAcquisition({
      listPrice: purchasePrice,
      shipping: shippingIn,
      coupon: listing?.coupon || null,
    });
    const synthetic = {
      title: listing?.title || '',
      buyNowPrice: purchasePrice,
      shippingCost: shippingIn,
      marketValue: resalePrice,
      marketConfidence: resalePrice > 0 ? 'medium' : 'low',
      marketStats: { count: 4 },
    };
    return analyzeQuickFlip({
      listing: synthetic,
      sellChannelId: channelId,
      outboundShipping: shippingOut,
      otherExpenses: feesExtra,
    });
  }, [purchasePrice, resalePrice, channelId, shippingIn, shippingOut, feesExtra, listing]);

  const profit = result.estimatedNetProfit;
  const roi = result.estimatedRoiPercent;

  return (
    <section className="ssm-resell-calc rounded-2xl border border-violet-400/30 bg-slate-950/60 p-4 sm:p-5">
      <h3 className="text-sm font-black uppercase tracking-[0.14em] text-violet-200 mb-3">
        Interactive resale calculator
      </h3>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-slate-300">
          Purchase price
          <input
            type="number"
            className="mt-1 w-full rounded-lg bg-slate-900 border border-white/10 px-3 py-2 text-white"
            value={purchasePrice}
            onChange={(e) => setPurchasePrice(Number(e.target.value) || 0)}
          />
        </label>
        <label className="text-xs text-slate-300">
          Expected resale price
          <input
            type="number"
            className="mt-1 w-full rounded-lg bg-slate-900 border border-white/10 px-3 py-2 text-white"
            value={resalePrice}
            onChange={(e) => setResalePrice(Number(e.target.value) || 0)}
          />
        </label>
        <label className="text-xs text-slate-300">
          Inbound shipping
          <input
            type="number"
            className="mt-1 w-full rounded-lg bg-slate-900 border border-white/10 px-3 py-2 text-white"
            value={shippingIn}
            onChange={(e) => setShippingIn(Number(e.target.value) || 0)}
          />
        </label>
        <label className="text-xs text-slate-300">
          Outbound shipping + packaging
          <input
            type="number"
            className="mt-1 w-full rounded-lg bg-slate-900 border border-white/10 px-3 py-2 text-white"
            value={shippingOut}
            onChange={(e) => setShippingOut(Number(e.target.value) || 0)}
          />
        </label>
        <label className="text-xs text-slate-300 sm:col-span-2">
          Selling platform
          <select
            className="mt-1 w-full rounded-lg bg-slate-900 border border-white/10 px-3 py-2 text-white"
            value={channelId}
            onChange={(e) => setChannelId(e.target.value)}
          >
            {Object.values(CHANNELS).map((ch) => (
              <option key={ch.id} value={ch.id}>
                {ch.label} {ch.integration === 'manual' ? '(estimated fees)' : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-slate-300 sm:col-span-2">
          Other expenses (insurance, supplies)
          <input
            type="number"
            className="mt-1 w-full rounded-lg bg-slate-900 border border-white/10 px-3 py-2 text-white"
            value={feesExtra}
            onChange={(e) => setFeesExtra(Number(e.target.value) || 0)}
          />
        </label>
      </div>
      <div className="mt-4 grid gap-2 sm:grid-cols-3 text-sm">
        <div className="rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2">
          <div className="text-slate-400 text-xs">True acquisition</div>
          <div className="font-bold text-white">{money(result.acquisitionCost)}</div>
        </div>
        <div className="rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2">
          <div className="text-slate-400 text-xs">Est. net profit</div>
          <div className={`font-bold ${profit > 0 ? 'text-emerald-300' : 'text-amber-200'}`}>
            {profit == null ? 'Insufficient data' : money(profit)}
          </div>
        </div>
        <div className="rounded-xl border border-white/10 bg-slate-900/80 px-3 py-2">
          <div className="text-slate-400 text-xs">Est. ROI</div>
          <div className="font-bold text-white">{roi == null ? '—' : `${roi}%`}</div>
        </div>
      </div>
      {result.message ? (
        <p className="mt-3 text-xs text-slate-400 leading-relaxed">{result.message}</p>
      ) : (
        <p className="mt-3 text-xs text-slate-500">
          Evidence confidence ~{Math.round((result.evidenceConfidence || 0) * 100)}% — not a guaranteed profit.
        </p>
      )}
    </section>
  );
}