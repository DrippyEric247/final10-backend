import React from 'react';
import ListingCardImage from '../listings/ListingCardImage';
import SellerTrustEvidence from '../trust/SellerTrustEvidence';
import EbayAuthenticityGuaranteeBadge from '../ebay/EbayAuthenticityGuaranteeBadge';
import {
  NO_QUALIFYING_AUCTION_MESSAGE,
  NO_QUALIFYING_BUY_NOW_MESSAGE,
  NO_RESELL_OPPORTUNITY_MESSAGE,
  trueAcquisitionBreakdown,
  totalPurchaseCost,
} from '../../lib/bestMoveSelection';
import { resolveDirectItemUrl } from '../../lib/bestMoveListingValidation';
import ScoutCouponBreakdown from '../scoutIntelligence/ScoutCouponBreakdown';
import BestMoveBetaBanner from './BestMoveBetaBanner';
import { explainBestMoveCoverage } from '../../lib/marketAwarenessApi';
import FounderStockXBestMoveNotes from './FounderStockXBestMoveNotes';
import { useEffect, useState } from 'react';

function toMoney(value) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return null;
  return `$${Math.round(amount).toLocaleString()}`;
}

function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  if (m >= 120) return `${Math.round(m / 60)}h`;
  return `${m}m ${String(sec).padStart(2, '0')}s`;
}

function knownNumber(raw) {
  const value = Number(raw);
  return raw != null && raw !== '' && Number.isFinite(value) ? value : null;
}

function SlotShell({ title, children }) {
  return (
    <article className="qscc-savvy-card rounded-2xl overflow-hidden flex flex-col border border-white/10 bg-slate-950/50 min-w-0">
      <div className="px-4 py-3 border-b border-amber-400/25 bg-amber-500/10">
        <h4 className="text-[11px] font-black tracking-[0.16em] text-amber-200 uppercase">{title}</h4>
      </div>
      {children}
    </article>
  );
}

function EmptySlot({ title, message }) {
  return (
    <SlotShell title={title}>
      <div className="p-4 flex flex-col gap-2">
        <p className="text-sm text-slate-300 leading-relaxed">{message}</p>
        <p className="text-xs leading-relaxed text-slate-400">
          Best Move is the best verified option within Final10's current marketplace coverage.
        </p>
      </div>
    </SlotShell>
  );
}

function ResellSlot({ selection, onView }) {
  if (!selection?.qualifying || !selection?.item) {
    return (
      <EmptySlot
        title="Best Resell Opportunity"
        message={selection?.emptyMessage || NO_RESELL_OPPORTUNITY_MESSAGE}
      />
    );
  }
  const item = selection.item;
  const url = resolveDirectItemUrl(item);
  const acq = trueAcquisitionBreakdown(item);
  return (
    <SlotShell title="Best Resell Opportunity">
      <div className="p-4 flex flex-col gap-2 min-w-0">
        <h5 className="text-white font-bold leading-snug line-clamp-3">{item.title}</h5>
        {selection.estimatedNetProfit != null ? (
          <p className="text-sm font-black text-emerald-300">
            Potential resale profit ~{toMoney(selection.estimatedNetProfit)}
            {selection.estimatedRoiPercent != null ? ` · ~${Math.round(selection.estimatedRoiPercent)}% ROI` : ''}
          </p>
        ) : null}
        <ScoutCouponBreakdown breakdown={acq} compact />
        {selection.reason ? (
          <p className="text-xs leading-relaxed text-violet-100/95 border border-violet-400/25 bg-violet-500/10 rounded-lg px-3 py-2">
            {selection.reason}
          </p>
        ) : null}
        <button
          type="button"
          className="qscc-savvy-btn qscc-savvy-btn--buy mt-auto self-start"
          onClick={() => {
            onView?.(item, 'resell_move');
            if (url) window.open(url, '_blank', 'noopener,noreferrer');
          }}
        >
          Review resale
        </button>
      </div>
    </SlotShell>
  );
}

function BestMoveCoverageNote({ item, price, format }) {
  const [note, setNote] = useState("Best Move is the best verified option within Final10's current marketplace coverage.");
  useEffect(() => {
    let stopped = false;
    if (!item) return undefined;
    const evidence = {
      itemId: item.itemId || item.id,
      title: item.title,
      price,
      marketValue: item.marketValue,
      condition: item.condition,
    };
    if (format === 'auction') {
      evidence.bidCount = item.bidCount;
      evidence.secondsRemaining = item.secondsRemaining;
    }
    explainBestMoveCoverage(evidence)
      .then((payload) => {
        if (stopped) return;
        const explanation = payload?.result?.explanation;
        const coverage = payload?.coverageLabel || "Best Move is the best verified option within Final10's current marketplace coverage.";
        setNote(explanation ? `${coverage} ${explanation}` : coverage);
      })
      .catch(() => {});
    return () => {
      stopped = true;
    };
  }, [item, price, format]);
  return <p className="text-xs leading-relaxed text-slate-300">{note}</p>;
}

function RecommendationSlot({ title, selection, emptyMessage, liveTick, format, onView }) {
  const qualifying = Boolean(selection?.qualifying && selection?.item);
  if (!qualifying) {
    return <EmptySlot title={title} message={selection?.emptyMessage || emptyMessage} />;
  }

  const item = selection.item;
  const price = format === 'auction'
    ? knownNumber(item.currentBidPrice ?? item.currentBid ?? item.price)
    : knownNumber(item.buyNowPrice ?? item.price);
  const secondsRaw = knownNumber(item.secondsRemaining);
  const seconds = secondsRaw == null ? null : Math.max(0, secondsRaw - (Number(liveTick) || 0));
  const bids = knownNumber(item.bidCount);
  const cost = totalPurchaseCost(item);
  const savings = selection.marketCredible && Number(selection.savings) > 0 ? Math.round(selection.savings) : null;
  const url = resolveDirectItemUrl(item);

  return (
    <SlotShell title={title}>
      <div className="grid sm:grid-cols-[minmax(0,0.9fr)_minmax(0,1.2fr)] min-w-0">
        <div className="relative aspect-[4/3] bg-slate-950">
          <ListingCardImage
            item={item}
            alt={String(item.title || 'Listing')}
            aspectRatio="4 / 3"
            borderRadius="0"
            frameClassName="absolute inset-0 w-full h-full bg-slate-950"
          />
        </div>
        <div className="p-4 flex flex-col gap-2 min-w-0">
          <EbayAuthenticityGuaranteeBadge item={item} />
          <h5 className="text-white font-bold leading-snug line-clamp-3">{item.title}</h5>
          {format === 'auction' ? (
            <>
              <p className="text-sm text-slate-200">
                <span className="text-slate-400">Current bid: </span>
                {price == null ? 'Current bid unavailable' : toMoney(price)}
              </p>
              <p className="text-sm text-slate-200">
                <span className="text-slate-400">Time remaining: </span>
                {seconds == null ? 'End time unavailable' : seconds === 0 ? 'Ended' : fmtTime(seconds)}
              </p>
              <p className="text-sm text-slate-200">
                <span className="text-slate-400">Bidder competition: </span>
                {bids == null ? 'Bidder count unavailable' : `${bids} bid${bids === 1 ? '' : 's'}`}
              </p>
              {cost?.coupon ? <ScoutCouponBreakdown breakdown={cost.coupon} compact /> : null}
            </>
          ) : (
            <>
              <p className="text-sm text-slate-200">
                <span className="text-slate-400">Buy It Now: </span>
                {price == null ? 'Price unavailable' : toMoney(price)}
              </p>
              <p className="text-sm text-slate-200">
                <span className="text-slate-400">Shipping: </span>
                {cost?.shippingKnown ? (cost.shipping === 0 ? 'Free shipping' : toMoney(cost.shipping)) : 'Shipping unavailable'}
              </p>
              <p className="text-sm text-slate-200">
                <span className="text-slate-400">Total: </span>
                {cost?.shippingKnown ? toMoney(cost.total) : 'Total unavailable until shipping is known'}
              </p>
            </>
          )}
          <SellerTrustEvidence listing={item} compact showDetailsToggle={false} />
          {cost?.coupon ? <ScoutCouponBreakdown breakdown={cost.coupon} compact /> : null}
          {savings != null ? (
            <p className="text-sm font-black text-emerald-300">Potential savings {toMoney(savings)}</p>
          ) : (
            <p className="text-xs text-slate-400">Market comparison is not strong enough to estimate savings.</p>
          )}
          {selection.reason ? (
            <p className="text-xs leading-relaxed text-violet-100/95 border border-violet-400/25 bg-violet-500/10 rounded-lg px-3 py-2">
              {selection.reason}
            </p>
          ) : null}
          <BestMoveCoverageNote item={item} price={price} format={format} />
          <button
            type="button"
            className="qscc-savvy-btn qscc-savvy-btn--buy mt-auto self-start"
            onClick={() => {
              onView?.(item, format === 'auction' ? 'auction_move' : 'buy_now_move');
              if (url) window.open(url, '_blank', 'noopener,noreferrer');
            }}
          >
            View Opportunity
          </button>
        </div>
      </div>
    </SlotShell>
  );
}

export default function DualBestMoveSlots({
  auction,
  buyNow,
  resell,
  liveTick = 0,
  onView,
  searchFailed = false,
}) {
  const failure = 'Listings could not be loaded. Retry the search to look for a qualifying opportunity.';
  return (
    <section aria-label="Best Move (Beta)" className="mb-8">
      <BestMoveBetaBanner />
      <div className="grid gap-4 lg:grid-cols-3">
        <RecommendationSlot
          title="Best Auction"
          selection={searchFailed ? { qualifying: false, emptyMessage: failure } : auction}
          emptyMessage={NO_QUALIFYING_AUCTION_MESSAGE}
          liveTick={liveTick}
          format="auction"
          onView={onView}
        />
        <RecommendationSlot
          title="Best Buy It Now"
          selection={searchFailed ? { qualifying: false, emptyMessage: failure } : buyNow}
          emptyMessage={NO_QUALIFYING_BUY_NOW_MESSAGE}
          liveTick={liveTick}
          format="buy_now"
          onView={onView}
        />
        <ResellSlot
          selection={searchFailed ? { qualifying: false, emptyMessage: failure } : resell}
          onView={onView}
        />
      </div>
      <FounderStockXBestMoveNotes auction={auction} buyNow={buyNow} resell={resell} />
    </section>
  );
}
