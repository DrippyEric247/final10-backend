import React from 'react';

function money(value) {
  const n = Number(value);
  if (!Number.isFinite(n)) return '—';
  return `$${n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
}

export default function ScoutCouponBreakdown({ breakdown, compact = false }) {
  if (!breakdown?.coupon) return null;
  const { listPrice, itemDiscount, discountedItemPrice, acquisitionBeforeTax, coupon, applied, verificationStatus, limitation } =
    breakdown;
  const badge = applied
    ? 'Coupon Applied'
    : verificationStatus === 'verified'
      ? 'Coupon Available'
      : 'Coupon (conditional)';

  return (
    <div
      className={`rounded-lg border border-emerald-400/25 bg-emerald-500/10 ${
        compact ? 'px-3 py-2 text-xs' : 'px-4 py-3 text-sm'
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 mb-1">
        <span className="font-black uppercase tracking-wide text-emerald-200 text-[10px]">{badge}</span>
        {coupon.code ? (
          <span className="text-emerald-100 font-mono text-xs">{coupon.code}</span>
        ) : null}
      </div>
      <dl className={`grid gap-1 ${compact ? 'text-slate-200' : 'text-slate-100'}`}>
        <div className="flex justify-between gap-3">
          <dt className="text-slate-400">Original</dt>
          <dd>{money(listPrice)}</dd>
        </div>
        {itemDiscount > 0 ? (
          <div className="flex justify-between gap-3">
            <dt className="text-slate-400">Coupon discount</dt>
            <dd className="text-emerald-300">−{money(itemDiscount)}</dd>
          </div>
        ) : null}
        <div className="flex justify-between gap-3">
          <dt className="text-slate-400">Discounted item</dt>
          <dd>{money(discountedItemPrice)}</dd>
        </div>
        <div className="flex justify-between gap-3 font-semibold">
          <dt className="text-slate-300">True acquisition (pre-tax)</dt>
          <dd>{money(acquisitionBeforeTax)}</dd>
        </div>
      </dl>
      {limitation ? <p className="mt-2 text-slate-400 text-xs leading-relaxed">{limitation}</p> : null}
    </div>
  );
}