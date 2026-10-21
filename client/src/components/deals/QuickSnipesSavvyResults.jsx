import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import { emitPowerToast } from '../../lib/final10PowerFeedback';
import { trackQuickSnipeAction } from '../../lib/analytics';
import promotionService from '../../services/promotionService';
import { hasAuthTokenForRanking } from '../../lib/serverListingRanking';
import { SAVVY_SCOUT } from '../../config/savvyScoutBranding';
import QuickSnipeSavvyRewards from './QuickSnipeSavvyRewards';
import { getConfidenceLabel, rankQuickSnipeListings } from '../../lib/quickSnipesBestMove';
import { buildSelectionReason, NO_SUITABLE_BEST_MOVE_MESSAGE, selectBestMove } from '../../lib/bestMoveSelection';
import ListingCardImage from '../listings/ListingCardImage';
import { NO_PERFECT_MATCH_MESSAGE } from '../../lib/bestMoveFallbackConfig';
import { isBestMoveDisplayable, resolveDirectItemUrl } from '../../lib/bestMoveListingValidation';
import SellerTrustEvidence from '../trust/SellerTrustEvidence';
import DealShareButton from './DealShareButton';
import { buildSellerTrustEvidence } from '../../lib/sellerTrustEvidence';

const TRENDING_SNEAKERS = [
  { label: 'Jordan 1', query: 'air jordan 1' },
  { label: 'Jordan 4', query: 'air jordan 4' },
  { label: 'Nike SB', query: 'nike sb dunk' },
  { label: 'Yeezy', query: 'yeezy' },
  { label: 'Off-White', query: 'off-white nike' },
  { label: 'New Balance', query: 'new balance 990' },
  { label: 'Travis Scott', query: 'travis scott sneaker' },
];

const TRENDING_TECH = [
  { label: 'MacBook Pro', query: 'macbook pro m3' },
  { label: 'RTX 4090', query: 'rtx 4090' },
  { label: 'Steam Deck', query: 'steam deck' },
  { label: 'PS5 Slim', query: 'playstation 5' },
  { label: 'iPad Pro', query: 'ipad pro m4' },
];

const TRENDING_WATCHES = [
  { label: 'Rolex Sub', query: 'rolex submariner' },
  { label: 'Omega Speedy', query: 'omega speedmaster' },
  { label: 'Seiko 5', query: 'seiko 5 sports' },
  { label: 'Cartier Tank', query: 'cartier tank watch' },
];

const TRENDING_BMW = [
  { label: 'E90 LCI', query: 'bmw e90 parts' },
  { label: 'M3 V8', query: 'bmw e92 m3 parts' },
  { label: 'E60 M5', query: 'bmw e60 m5 exhaust' },
  { label: 'F80 M3', query: 'bmw f80 m3 carbon' },
];

const TRENDING_COLLECTIBLES = [
  { label: 'Pokémon', query: 'pokemon cards' },
  { label: 'Sports Cards', query: 'sports cards lot' },
  { label: 'Hot Wheels', query: 'hot wheels rare' },
  { label: 'MTG', query: 'magic the gathering cards' },
];

function toMoney(v) {
  const n = Number(v);
  if (!Number.isFinite(n)) return '—';
  return `$${Math.round(n).toLocaleString()}`;
}

function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}m ${String(sec).padStart(2, '0')}s`;
}

function sellerUsername(item) {
  const s = item.seller;
  if (typeof s === 'string' && s.trim()) return s.trim();
  if (s && typeof s === 'object') {
    const u = s.username ?? s.userId ?? s.sellerUserName;
    if (u != null) return String(u).trim();
  }
  return String(item.sellerUsername || '').trim();
}

function feedbackCount(item) {
  const s = item.seller;
  if (s && typeof s === 'object') {
    const n = Number(s.feedbackScore ?? s.feedbackCount);
    if (Number.isFinite(n)) return n;
  }
  const flat = Number(item.sellerFeedbackCount ?? item.sellerFeedbackScore);
  return Number.isFinite(flat) ? flat : 0;
}

function accountAgeDays(item) {
  const s = item.seller;
  if (s && typeof s === 'object') {
    const d = s.sellerRegistrationDate || s.accountCreationDate;
    if (d) {
      const t = new Date(String(d)).getTime();
      if (!Number.isNaN(t)) return Math.max(0, Math.floor((Date.now() - t) / 86400000));
    }
  }
  const flat = Number(item.sellerAccountAgeDays ?? item.sellerRegistrationDays);
  return Number.isFinite(flat) ? flat : null;
}

function imageCount(item) {
  if (Array.isArray(item.images)) return item.images.length;
  if (Array.isArray(item.thumbnailImages)) return item.thumbnailImages.length;
  if (Array.isArray(item.additionalImages)) return item.additionalImages.length;
  const n = Number(item.imageCount);
  return Number.isFinite(n) ? n : item.imageUrl ? 1 : 0;
}

/**
 * Derive Savvy trust chips from listing + trust engine outputs already on the item.
 */
function buildTrustBadges(item) {
  const badges = [];
  const trust = Number(item.trustScore) || 0;
  const fb = feedbackCount(item);
  const age = accountAgeDays(item);
  const imgs = imageCount(item);
  const price = Number(item.buyNowPrice ?? item.currentBidPrice ?? item.price ?? 0);
  const market = Number(item.marketValue ?? 0);
  const suspiciousTitle = /replica|counterfeit|100% authentic fake/i.test(String(item.title || ''));

  if (item.savvyVerifiedSeller) {
    badges.push({ key: 'verified', label: 'VERIFIED SELLER', icon: '✅', tone: 'emerald' });
  }
  if (fb >= 500 && trust >= 70) {
    badges.push({ key: 'history', label: 'TRUSTED HISTORY', icon: '🛡️', tone: 'sky' });
  }
  if (item.safeToRecommend && trust >= 62 && imgs >= 1) {
    badges.push({ key: 'safe', label: 'SAFE SNIPE', icon: '🔒', tone: 'violet' });
  }
  if (Number(item.confidenceScore) >= 78 || Number(item.aiConfidence) >= 82) {
    badges.push({ key: 'conf', label: 'HIGH CONFIDENCE', icon: '⚡', tone: 'amber' });
  }
  if (trust >= 55 && item.safeToRecommend && !item.savvyWarningHeadline && market > 0 && price > 0 && price >= market * 0.35) {
    badges.push({ key: 'lowrisk', label: 'LOW RISK', icon: '✓', tone: 'slate' });
  }
  if ((age != null && age < 120) || (fb < 10 && fb >= 0)) {
    badges.push({ key: 'new', label: 'NEW SELLER WARNING', icon: '⚠️', tone: 'orange' });
  }
  if (!item.safeToRecommend || trust < 38 || suspiciousTitle || (market > 0 && price > 0 && price < market * 0.12)) {
    badges.push({ key: 'risky', label: 'RISKY DEAL', icon: '❌', tone: 'rose' });
  }

  const seen = new Set();
  const uniq = badges.filter((b) => {
    if (seen.has(b.key)) return false;
    seen.add(b.key);
    return true;
  });
  uniq.sort((a, b) => {
    const warn = (k) => (k === 'risky' || k === 'new' ? 0 : 1);
    if (warn(a.key) !== warn(b.key)) return warn(a.key) - warn(b.key);
    return 0;
  });
  return uniq.slice(0, 4);
}

function buildSnipeTags(scored) {
  const tags = [];
  const bids = Number(scored?.item?.bidCount || 0);
  const evidence = buildSellerTrustEvidence(scored?.item || {});
  if (bids <= 2) tags.push({ key: 'lowcomp', label: 'LOW COMPETITION', tone: 'hot' });
  if (
    (evidence.positiveFeedbackPercent || 0) >= 98 &&
    (evidence.feedbackCount || 0) >= 100
  ) {
    tags.push({ key: 'trust', label: 'STRONG SELLER', tone: 'cyan' });
  } else if (evidence.evidenceState === 'LIMITED_HISTORY') {
    tags.push({ key: 'watch', label: 'LIMITED HISTORY', tone: 'violet' });
  } else if (evidence.evidenceState === 'CHECK_DETAILS' || evidence.evidenceState === 'CONCERN_DETECTED') {
    tags.push({ key: 'watch', label: 'CHECK DETAILS', tone: 'violet' });
  }
  if (scored?.extraordinary) tags.push({ key: 'top', label: 'TOP PICK', tone: 'gold' });
  return tags.slice(0, 3);
}

function getHeroConfidenceTier(scored) {
  const s =
    Number(scored?.confidenceScore ?? scored?.item?.confidenceScore ?? scored?.item?.aiConfidence) || 0;
  if (s >= 75) return 'High';
  if (s >= 55) return 'Medium';
  return 'Low';
}

function getSearchStrengthLabel(count) {
  if (count >= 10) return 'Strong';
  if (count >= 4) return 'Moderate';
  if (count >= 1) return 'Light';
  return null;
}

function OpportunityCard({
  scored,
  liveTick,
  variant = 'snipe',
  onMeaningfulView,
  saveAlert,
  openSeller,
  searchQuery = '',
  index = 0,
}) {
  const { item, risky, savings, savingsPct } = scored;
  const price = Number(item.buyNowPrice ?? item.currentBidPrice ?? item.price ?? 0);
  const market = Number(item.marketValue ?? 0);
  const secondsRaw = Number(item.secondsRemaining);
  const secondsKnown = Number.isFinite(secondsRaw);
  const seconds = secondsKnown ? Math.max(0, secondsRaw - liveTick) : null;
  const bidsRaw = Number(item.bidCount);
  const bidsKnown = item.bidCount != null && item.bidCount !== '' && Number.isFinite(bidsRaw);
  const showSavings = scored.marketCredible !== false && Number(savings) > 0 && Number.isFinite(Number(savingsPct));
  const badges = buildTrustBadges(item);
  const snipeTags = buildSnipeTags(scored);
  const url = resolveDirectItemUrl(item);
  const isHero = variant === 'hero';
  const heroConf = isHero ? getHeroConfidenceTier(scored) : null;

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ delay: Math.min(0.35, index * 0.04) }}
      className={`qscc-savvy-card group rounded-2xl overflow-hidden flex flex-col ${
        isHero ? 'qscc-savvy-card--hero border-2 border-amber-400/45' : ''
      } ${risky ? 'qscc-savvy-card--risky' : ''}`}
    >
      {isHero ? (
        <div className="px-4 py-3 border-b border-amber-400/25 bg-amber-500/10">
          <div className="text-[10px] font-black tracking-[0.22em] text-amber-200 uppercase">🔥 Best Move</div>
          {heroConf ? (
            <div className="mt-1 text-xs font-bold text-amber-100/90">
              Best Move Confidence: <span className="text-white">{heroConf}</span>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className={`qscc-savvy-card__media relative aspect-[4/3] bg-slate-950 ${isHero ? 'md:aspect-[16/9]' : ''}`}>
        <ListingCardImage
          item={item}
          alt={String(item.title || 'Listing')}
          aspectRatio={isHero ? '16 / 9' : '4 / 3'}
          borderRadius="0"
          frameClassName="absolute inset-0 w-full h-full bg-slate-950"
          imgClassName="transition duration-500 group-hover:scale-[1.04]"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-transparent to-transparent opacity-90 pointer-events-none" />
        <div className="absolute top-2 left-2 right-2 flex flex-wrap gap-1">
          {snipeTags.map((t) => (
            <span key={t.key} className={`qscc-snipe-tag qscc-snipe-tag--${t.tone}`}>
              {t.label}
            </span>
          ))}
          {badges.slice(0, isHero ? 2 : 1).map((b) => (
            <span key={b.key} className={`qscc-trust-badge qscc-trust-badge--${b.tone}`}>
              <span aria-hidden>{b.icon}</span> {b.label}
            </span>
          ))}
        </div>
        <div className="absolute bottom-2 left-2 right-2 flex justify-between items-end gap-2">
          {item.isAuction && secondsKnown ? (
            <span className="text-[10px] font-black tracking-wider text-white/90 bg-black/50 px-2 py-1 rounded-md border border-white/10">
              ENDS {fmtTime(seconds)}
            </span>
          ) : (
            <span />
          )}
          {bidsKnown ? (
            <span className="text-[10px] font-black text-amber-200 bg-amber-500/15 px-2 py-1 rounded-md border border-amber-400/30">
              {bidsRaw} bid{bidsRaw === 1 ? '' : 's'}
            </span>
          ) : null}
        </div>
      </div>

      <div className="p-4 sm:p-5 flex flex-col flex-1 bg-gradient-to-b from-slate-900/40 to-slate-950/95">
        {!isHero ? (
          <div className="text-[10px] font-black tracking-[0.2em] text-cyan-300 uppercase">⚡ Top Quick Snipe</div>
        ) : null}
        <h4 className={`mt-1 text-white font-bold leading-snug line-clamp-2 ${isHero ? 'text-base sm:text-lg' : 'text-sm sm:text-base'}`}>
          {item.title}
        </h4>
        <div className="mt-3 text-xs text-slate-300 space-y-1.5">
          {market > 0 && scored.marketCredible !== false ? (
            <div>
              <span className="text-slate-400">Market Value:</span>{' '}
              <span className="font-bold text-slate-100">{toMoney(market)}</span>
            </div>
          ) : null}
          <div>
            <span className="text-slate-400">Current Price:</span>{' '}
            <span className="font-bold text-slate-100">{toMoney(price)}</span>
          </div>
          {showSavings ? (
            <div className="text-emerald-300 font-black">
              Est. savings: {toMoney(savings)}
              {` (${Math.round(savingsPct)}%)`}
            </div>
          ) : isHero ? (
            <div className="text-slate-400">Market comparison is not strong enough to estimate a discount.</div>
          ) : null}
          <div className="mt-2">
            <SellerTrustEvidence listing={item} compact showDetailsToggle={false} />
          </div>
          {isHero && scored.pickReason ? (
            <div className="mt-3 text-xs leading-relaxed text-violet-100/95 border border-violet-400/25 bg-violet-500/10 rounded-lg px-3 py-2.5">
              <strong className="text-violet-200">Why this is the Best Move:</strong> {scored.pickReason}
            </div>
          ) : null}
        </div>

        <QuickSnipeSavvyRewards item={item} effectiveSavings={savings} />

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            className="qscc-savvy-btn qscc-savvy-btn--buy"
            onClick={() => {
              onMeaningfulView(item, isHero ? 'hero_buy' : 'lane_buy');
              if (url) window.open(url, '_blank', 'noopener,noreferrer');
            }}
          >
            View Deal
          </button>
          <button
            type="button"
            className="qscc-savvy-btn qscc-savvy-btn--ghost"
            onClick={() => onMeaningfulView(item, isHero ? 'hero_watch' : 'lane_watch')}
          >
            Watch
          </button>
          {!isHero ? (
            <button type="button" className="qscc-savvy-btn qscc-savvy-btn--ghost" onClick={() => onMeaningfulView(item, 'lane_pass')}>
              Pass
            </button>
          ) : null}
          <button type="button" className="qscc-savvy-btn qscc-savvy-btn--accent" onClick={() => saveAlert(item, searchQuery)}>
            Save alert
          </button>
          <DealShareButton deal={item} compact shareSource="share" />
          <button
            type="button"
            className="qscc-savvy-btn qscc-savvy-btn--ghost"
            disabled={!sellerUsername(item)}
            onClick={() => openSeller(item)}
          >
            View seller
          </button>
        </div>
      </div>
    </motion.article>
  );
}

function BestMoveFallbackCard({
  fallback,
  liveTick,
  onMeaningfulView,
  saveAlert,
  searchQuery,
}) {
  const item = fallback?.item;
  if (!item) return null;
  const price = Number(item.buyNowPrice ?? item.currentBidPrice ?? item.price ?? 0);
  const savings = fallback.marketCredible ? Number(fallback.savings) || 0 : 0;
  const savingsPct = fallback.marketCredible ? Number(fallback.savingsPct) || 0 : 0;
  const confidence = fallback.confidence || getConfidenceLabel(fallback.confidenceScore ?? item.confidenceScore);
  const url = resolveDirectItemUrl(item);
  const secondsRaw = Number(item.secondsRemaining);
  const secondsKnown = Number.isFinite(secondsRaw);
  const seconds = secondsKnown ? Math.max(0, secondsRaw - liveTick) : null;
  const bidsRaw = Number(item.bidCount);
  const bidsKnown = item.bidCount != null && item.bidCount !== '' && Number.isFinite(bidsRaw);

  return (
    <motion.article
      layout
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      className="qscc-savvy-card qscc-savvy-card--fallback rounded-2xl overflow-hidden flex flex-col border-2 border-cyan-400/40 mb-6"
    >
      <div className="px-5 py-4 border-b border-cyan-400/25 bg-cyan-500/10">
        <div className="text-[10px] font-black tracking-[0.22em] text-cyan-200 uppercase">Best Move Available Right Now</div>
        <p className="mt-2 text-sm text-cyan-50/95 leading-relaxed">
          {NO_PERFECT_MATCH_MESSAGE}
        </p>
      </div>
      <div className="grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1.4fr)] gap-0">
        <div className="qscc-savvy-card__media relative aspect-[4/3] md:aspect-auto md:min-h-[260px] bg-slate-950">
          <ListingCardImage
            item={item}
            alt={String(item.title || 'Listing')}
            aspectRatio="4 / 3"
            borderRadius="0"
            frameClassName="absolute inset-0 w-full h-full bg-slate-950"
          />
          <div className="absolute top-3 left-3">
            <span className={`qscc-confidence-badge qscc-confidence-badge--${confidence.key}`}>
              {confidence.label}
            </span>
          </div>
        </div>
        <div className="p-5 sm:p-6 flex flex-col bg-gradient-to-b from-slate-900/50 to-slate-950">
          <h4 className="text-white font-bold text-lg leading-snug line-clamp-3">{item.title}</h4>
          <div className="mt-3 text-sm text-slate-300 space-y-1.5">
            <div><span className="text-slate-400">Price:</span> <span className="font-bold text-white">{toMoney(price)}</span></div>
            {savings > 0 ? (
              <div className="text-emerald-300 font-black">
                Est. savings: {toMoney(savings)}
                {` (${Math.round(savingsPct)}%)`}
              </div>
            ) : (
              <div className="text-slate-400">Market comparison is not strong enough to estimate a discount.</div>
            )}
            <div className="mt-2">
              <SellerTrustEvidence listing={item} compact showDetailsToggle={false} />
            </div>
            {item.isAuction && secondsKnown ? (
              <div><span className="text-slate-400">Ends in:</span> <span className="font-bold text-amber-200">{fmtTime(seconds)}</span></div>
            ) : null}
            {bidsKnown ? (
              <div><span className="text-slate-400">Bids:</span> <span className="font-bold text-amber-200">{bidsRaw}</span></div>
            ) : null}
          </div>
          <div className="mt-3 text-xs leading-relaxed text-violet-100/95 border border-violet-400/25 bg-violet-500/10 rounded-lg px-3 py-2.5">
            <strong className="text-violet-200">Why Savvy Scout picked it:</strong>{' '}
            {fallback.pickReason || NO_PERFECT_MATCH_MESSAGE}
          </div>
          <QuickSnipeSavvyRewards item={item} effectiveSavings={savings} />
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              className="qscc-savvy-btn qscc-savvy-btn--buy"
              onClick={() => {
                onMeaningfulView(item, 'fallback_view_deal');
                if (url) window.open(url, '_blank', 'noopener,noreferrer');
              }}
            >
              View Deal
            </button>
            <button
              type="button"
              className="qscc-savvy-btn qscc-savvy-btn--accent"
              onClick={() => saveAlert(item, searchQuery)}
            >
              Create Alert for Better Deal
            </button>
          </div>
        </div>
      </div>
    </motion.article>
  );
}

function TrendingRow({ title, chips, runHunt }) {
  return (
    <div className="qscc-trend-block">
      <div className="qscc-trend-block__title">{title}</div>
      <div className="qscc-trend-block__chips">
        {chips.map((c) => (
          <button
            key={c.label}
            type="button"
            className="qscc-trend-chip"
            onClick={() =>
              runHunt(c.query, 'trending_chip', {
                ebayCategoryId: '',
                loadingMessage: `Launching ${c.label} hunt...`,
              })
            }
          >
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function QuickSnipesSavvyResults({
  loading,
  items,
  liveTick,
  mode,
  showPass,
  setShowPass,
  runHunt,
  onMeaningfulView,
  fallbackBestMove = null,
  searchQuery = '',
  category = '',
}) {
  const [banner, setBanner] = useState('');
  const [showAllSnipes, setShowAllSnipes] = useState(false);

  useEffect(() => {
    setShowAllSnipes(false);
  }, [searchQuery, items?.length]);

  const ranked = useMemo(() => {
    const all = rankQuickSnipeListings(items || [], liveTick);
    return all.filter((row) => isBestMoveDisplayable(row.item, { requireTrust: true, log: false }));
  }, [items, liveTick]);

  const displayFallback = useMemo(() => {
    if (!fallbackBestMove?.item) return null;
    return isBestMoveDisplayable(fallbackBestMove.item, { requireTrust: true, log: false })
      ? fallbackBestMove
      : null;
  }, [fallbackBestMove]);

  const bestMoveView = useMemo(() => {
    if (mode !== 'best_move') return null;
    const selection = selectBestMove(items || [], { query: searchQuery, category, liveTick });
    const ordered = selection.ordered.filter((row) =>
      isBestMoveDisplayable(row.item, { requireTrust: true, log: false })
    );
    const heroRow = ordered.find((row) => row.genuine) || null;
    const closestRow = heroRow ? null : ordered[0] || null;
    const toCard = (row, isFallback) => ({
      item: row.item,
      savings: row.marketCredible ? row.savings : 0,
      savingsPct: row.marketCredible ? row.savingsPct : 0,
      risky: Boolean(row.risky),
      marketCredible: Boolean(row.marketCredible),
      pickReason: buildSelectionReason(row, { isFallback }),
      confidenceScore: Number(row.item.trustScore) || 0,
      confidence: getConfidenceLabel(Number(row.item.trustScore) || 0),
    });
    return {
      hero: heroRow ? toCard(heroRow, false) : null,
      closest: closestRow ? toCard(closestRow, true) : null,
      others: ordered
        .filter((row) => row !== heroRow && row !== closestRow)
        .map((row) => toCard(row, !row.genuine)),
      honestEmpty: !heroRow && !closestRow,
    };
  }, [mode, items, searchQuery, category, liveTick]);

  const heroDeal = mode === 'best_move' ? bestMoveView?.hero || null : ranked[0] || null;
  const snipeDeals = mode === 'best_move' ? bestMoveView?.others || [] : ranked.slice(1);
  const closestFallback =
    mode === 'best_move'
      ? bestMoveView?.closest || (!items?.length ? displayFallback : null)
      : null;
  const INITIAL_SNIPE_VISIBLE = 11;
  const visibleSnipes = showAllSnipes ? snipeDeals : snipeDeals.slice(0, INITIAL_SNIPE_VISIBLE);
  const hiddenSnipeCount = Math.max(0, snipeDeals.length - INITIAL_SNIPE_VISIBLE);
  const showFallbackCard =
    mode === 'best_move'
      ? Boolean(closestFallback?.item)
      : ranked.length === 0 && Boolean(displayFallback?.item);
  const honestBestMoveEmpty = mode === 'best_move' && Boolean(bestMoveView?.honestEmpty) && !showFallbackCard;

  const headerPool =
    mode === 'best_move' ? [heroDeal, closestFallback, ...snipeDeals].filter((row) => row?.item) : ranked;
  const headerStats = (() => {
    const n = headerPool.length;
    if (!n) return { count: 0, lowComp: false, searchStrength: null };
    const knownBids = headerPool.filter(
      (r) => r.item.bidCount != null && r.item.bidCount !== '' && Number.isFinite(Number(r.item.bidCount))
    );
    const lowBids = knownBids.filter((r) => Number(r.item.bidCount) <= 2).length;
    return {
      count: n,
      lowComp: knownBids.length > 0 && lowBids / knownBids.length >= 0.38,
      searchStrength: getSearchStrengthLabel(n),
    };
  })();

  const saveAlert = useCallback(async (item, alertQuery = '') => {
    try {
      const id = String(item.itemId ?? '');
      const key = 'f10_quick_snipe_alerts_v1';
      const raw = JSON.parse(localStorage.getItem(key) || '[]');
      if (raw.some((x) => String(x.id) === id)) {
        setBanner('Already watching this deal in Saved Alerts.');
        window.setTimeout(() => setBanner(''), 2800);
        return;
      }

      if (hasAuthTokenForRanking()) {
        await promotionService.watchListing(id, {
          title: String(item.title || '').slice(0, 120),
          image: String(item.imageUrl || item.image || ''),
          url: String(resolveDirectItemUrl(item) || ''),
        });
      }

      raw.unshift({
        id,
        title: String(item.title || '').slice(0, 120),
        query: String(alertQuery || item.title || '').slice(0, 40),
        savedAt: Date.now(),
      });
      localStorage.setItem(key, JSON.stringify(raw.slice(0, 40)));
      trackQuickSnipeAction('save_alert', { itemId: id });
      emitPowerToast(8, 'Deal alert saved to your dock.');
      setBanner('Saved to Savvy Deal Alerts.');
      window.setTimeout(() => setBanner(''), 2800);
    } catch {
      setBanner('Could not save alert — try again.');
      window.setTimeout(() => setBanner(''), 2500);
    }
  }, []);

  const openSeller = useCallback((item) => {
    const u = sellerUsername(item);
    if (!u) return;
    const url = `https://www.ebay.com/usr/${encodeURIComponent(u)}`;
    window.open(url, '_blank', 'noopener,noreferrer');
    trackQuickSnipeAction('view_seller', { itemId: String(item.itemId ?? '') });
  }, []);

  if (loading) {
    return (
      <div className="qscc-savvy-wrap qscc-glass rounded-2xl border border-violet-500/25 p-5 sm:p-8">
        <div className="qscc-savvy-shimmer qscc-savvy-shimmer--title mb-6" />
        <div className="grid gap-4 grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="qscc-savvy-card qscc-savvy-card--skeleton rounded-2xl overflow-hidden">
              <div className="qscc-savvy-shimmer qscc-savvy-shimmer--img" />
              <div className="p-4 space-y-2">
                <div className="qscc-savvy-shimmer qscc-savvy-shimmer--line" />
                <div className="qscc-savvy-shimmer qscc-savvy-shimmer--line short" />
              </div>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (honestBestMoveEmpty || (!ranked.length && !showFallbackCard && !heroDeal)) {
    return (
      <div className="qscc-savvy-wrap qscc-glass rounded-2xl border border-violet-500/25 p-5 sm:p-8">
        <div className="rounded-2xl border border-slate-600/40 bg-slate-900/40 px-5 py-8 text-center">
          <div className="text-xs font-black tracking-[0.2em] uppercase text-violet-300 mb-2">Savvy Scout Report</div>
          <h3 className="text-xl font-black text-white">
            {mode === 'best_move' ? NO_SUITABLE_BEST_MOVE_MESSAGE : 'Scout is still scanning.'}
          </h3>
          <p className="text-sm text-slate-300 mt-2 max-w-lg mx-auto">
            {mode === 'best_move'
              ? 'Unrelated listings are not labeled as your Best Move. Try a more specific search, or create an alert for the next relevant deal.'
              : 'Try another category or create an alert — Savvy Scout will notify you when a strong deal appears.'}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="qscc-savvy-wrap qscc-glass rounded-2xl border border-violet-500/30 p-5 sm:p-8 shadow-[0_0_60px_rgba(139,92,246,0.12)]">
      {banner ? (
        <div className="mb-4 rounded-xl border border-emerald-500/35 bg-emerald-500/10 px-4 py-2.5 text-sm text-emerald-100" role="status">
          {banner}
        </div>
      ) : null}

      <div className="qscc-trending-strip space-y-4 mb-8">
        <div className="text-xs font-black tracking-[0.2em] text-fuchsia-200/90 uppercase">Savvy radar</div>
        <TrendingRow title="Trending sneaker hunts" chips={TRENDING_SNEAKERS} runHunt={runHunt} />
        <TrendingRow title="Trending tech" chips={TRENDING_TECH} runHunt={runHunt} />
        <div className="grid gap-4 sm:grid-cols-2">
          <TrendingRow title="Trending watches" chips={TRENDING_WATCHES} runHunt={runHunt} />
          <TrendingRow title="Trending BMW parts" chips={TRENDING_BMW} runHunt={runHunt} />
        </div>
        <TrendingRow title="Trending collectibles" chips={TRENDING_COLLECTIBLES} runHunt={runHunt} />
      </div>

      <div className="qscc-savvy-header flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4 mb-8">
        <div>
          <p className="text-xs font-black tracking-[0.22em] text-cyan-300/90 uppercase mb-2">
            Savvy Scout Report
            {mode === 'best_move' ? ' · ⭐ Best Move' : mode === 'auction' ? ' · 🔨 Auctions' : ' · 🛒 Buy It Now'}
          </p>
          <h3 className="text-2xl sm:text-3xl font-black text-white tracking-tight uppercase">
            {SAVVY_SCOUT.shortTitle} found{' '}
            <span className="text-transparent bg-clip-text bg-gradient-to-r from-amber-300 to-fuchsia-400">
              {headerStats.count}
            </span>{' '}
            {headerStats.count === 1 ? 'opportunity' : 'opportunities'}
          </h3>
          <div className="mt-3 flex flex-wrap gap-2 text-xs sm:text-sm font-bold">
            {headerStats.searchStrength ? (
              <span className="qscc-savvy-pill qscc-savvy-pill--cyan">
                Search Strength: {headerStats.searchStrength}
              </span>
            ) : null}
            <span className={`qscc-savvy-pill ${headerStats.lowComp ? 'qscc-savvy-pill--hot' : ''}`}>
              {headerStats.lowComp ? 'LOW COMPETITION DETECTED' : 'MIXED COMPETITION'}
            </span>
          </div>
        </div>
        <div className="flex flex-col sm:flex-row sm:items-center gap-3">
          {mode === 'best_move' ? (
            <label className="text-xs text-slate-300 inline-flex items-center gap-2 whitespace-nowrap">
              <input type="checkbox" checked={showPass} onChange={(e) => setShowPass(e.target.checked)} />
              Show pass listings
            </label>
          ) : (
            <span className="qscc-savvy-pill qscc-savvy-pill--cyan">
              {mode === 'auction' ? '🔨 Auctions only' : '🛒 Buy It Now only'}
            </span>
          )}
        </div>
      </div>

      {showFallbackCard ? (
        <BestMoveFallbackCard
          fallback={mode === 'best_move' ? closestFallback : displayFallback}
          liveTick={liveTick}
          onMeaningfulView={onMeaningfulView}
          saveAlert={saveAlert}
          searchQuery={searchQuery}
        />
      ) : null}

      {heroDeal ? (
        <section className="mb-8" aria-label="Best Move">
          <OpportunityCard
            scored={heroDeal}
            liveTick={liveTick}
            variant="hero"
            onMeaningfulView={onMeaningfulView}
            saveAlert={saveAlert}
            openSeller={openSeller}
            searchQuery={searchQuery}
            index={0}
          />
        </section>
      ) : null}

      {visibleSnipes.length > 0 ? (
        <section className="qscc-top-snipes" aria-label="Top Quick Snipes">
          <div className="flex items-center justify-between gap-3 mb-4">
            <h4 className="text-lg sm:text-xl font-black text-white uppercase tracking-tight">
              ⚡ Top Quick Snipes
            </h4>
            <span className="text-xs font-bold text-slate-400">
              Showing {Math.min(ranked.length, 1 + visibleSnipes.length)} of {headerStats.count}
            </span>
          </div>
          <div className="qscc-top-snipes__grid grid gap-5 grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
            {visibleSnipes.map((scored, idx) => (
              <OpportunityCard
                key={scored.item.itemId}
                scored={scored}
                liveTick={liveTick}
                variant="snipe"
                onMeaningfulView={onMeaningfulView}
                saveAlert={saveAlert}
                openSeller={openSeller}
                searchQuery={searchQuery}
                index={idx + 1}
              />
            ))}
          </div>
          {!showAllSnipes && hiddenSnipeCount > 0 ? (
            <div className="mt-6 flex justify-center">
              <button
                type="button"
                className="qscc-view-all-btn"
                onClick={() => setShowAllSnipes(true)}
              >
                View All {headerStats.count} Opportunities
              </button>
            </div>
          ) : null}
        </section>
      ) : mode === 'best_move' && (heroDeal || closestFallback) && snipeDeals.length === 0 ? (
        <p className="text-sm text-slate-300 text-center py-2">1 relevant opportunity matches this search.</p>
      ) : ranked.length === 1 ? (
        <p className="text-sm text-slate-300 text-center py-2">1 opportunity found — scout is widening the search for more.</p>
      ) : null}
    </div>
  );
}
