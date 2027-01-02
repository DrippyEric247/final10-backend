import React, { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLocation, useNavigate } from 'react-router-dom';
import { listingModeForReachedStage, useSearchLadderListings } from '../hooks/useSearchLadderListings';
import SearchLadderStatus from '../components/deals/SearchLadderStatus';
import MarketAwarenessPanel from '../components/search/MarketAwarenessPanel';
import { emitBattlePassAction } from '../lib/battlePassActionBus';
import { trackLocalDealsSearch } from '../lib/api';
import { recordDealView } from '../lib/final10PowerEngine';
import { recordBattlePassXp } from '../lib/battlePassEngine';
import { emitPowerToast } from '../lib/final10PowerFeedback';
import { evaluateBestMove } from '../lib/bestMoveEngine';
import { evaluateTrustScore, trustScoreInputFromListing } from '../lib/trustScoreEngine';
import { scoreListing } from '../lib/listingSectionsEngine';
import { SCOUT_LABELS } from '../config/savvyScoutBranding';
import GlobalSmartSearch from '../components/search/GlobalSmartSearch';
import { useSearchIntent } from '../context/SearchIntentContext';
import { filterItemsByIntent } from '../lib/smartSearch';
import { emitTourAction } from '../lib/tourGuide';
import { recordSearchSignal } from '../lib/sellerTrendEngine';
import { api } from '../lib/api';
import {
  DEV_SUBSCRIPTION_TOOLS_EVENT,
  getAdvantageTier,
  getBestMoveBoostedCap,
  getEffectiveSubscriptionTier,
  getTierForQuickSnipesBoost,
  setCurrentSubscriptionTier,
} from '../lib/tierMultiplier';
import { useSavvyMultiplier } from '../hooks/useSavvyMultiplier';
import {
  formatBestMoveUsageLine,
  getBestMoveUpgradePrompt,
  readBestMoveUsage,
  subscribeBestMoveUsage,
  consumeBestMoveCreditServer,
  refreshBestMoveUsageFromServer,
  applyServerBestMoveUsage,
} from '../lib/bestMoveUsage';
import { syncServerEntitlementsFromApiPayload } from '../lib/entitlementCache';
import { isBetaTester, FOUNDING_TESTER_BADGE } from '../lib/betaTesterAccess';
import { useScoutScanRegistration } from '../hooks/useScoutScanRegistration';
import { trackQuickSnipeAction, trackQuickSnipeSearch, trackUpgradeClicked } from '../lib/analytics';
import LoadingState from '../components/ui/states/LoadingState';
import ErrorState from '../components/ui/states/ErrorState';
import EmptyState from '../components/ui/states/EmptyState';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import QuickSnipesSavvyResults from '../components/deals/QuickSnipesSavvyResults';
import EbayAuthenticityGuaranteeBadge from '../components/ebay/EbayAuthenticityGuaranteeBadge';
import {
  applyIntentPoolFallback,
  getConfidenceLabel,
  rankQuickSnipeListings,
  resolveQuickSnipesBestMove,
} from '../lib/quickSnipesBestMove';
import {
  assessMarketEvidence,
  buildSelectionReason,
  NO_SUITABLE_BEST_MOVE_MESSAGE,
  selectTripleBestMoves,
} from '../lib/bestMoveSelection';
import { mergeListingPages } from '../lib/listingPages';
import { ebayFriendlyMessage } from '../lib/ebayClient';
import ebayService from '../services/ebayService';
import { buildSellerTrustEvidence, sellerTrustEvidenceSummary } from '../lib/sellerTrustEvidence';
import { isBestMoveDisplayable } from '../lib/bestMoveListingValidation';
import { auditQuickSnipes, auditBestMove } from '../lib/auditLog';
import {
  applyServerRankToListing,
  listingKey,
  useServerListingRanks,
} from '../lib/serverListingRanking';
import DealPhilosophyBanner from '../components/navigation/DealPhilosophyBanner';
import { DEFAULT_DEAL_SEARCH_MODE, listingModeForSearchMode, writePersistedSearchMode } from '../lib/dealSearchMode';
import {
  BUYER_PROTECTION_FILTER_MODES,
  detectBuyerProtectionVertical,
  filterListingsByBuyerProtectionMode,
  isBuyerProtectionSensitiveVertical,
  summarizeBuyerProtection,
} from '@savvy/core/intelligence';
import BuyerProtectionFilterBar from '../components/buyerProtection/BuyerProtectionFilterBar';
import {
  initialBuyerProtectionMode,
  writeBuyerProtectionFilterMode,
} from '../lib/buyerProtectionPrefs';
import '../styles/QuickSnipesCommandCenter.css';
import CustomizeYourHunt, { emptySelections } from '../components/deals/CustomizeYourHunt';
import {
  SavvyHuntSearch,
  SavvyHuntCustomize,
  SavvyHuntSearching,
  SavvyHuntDelivery,
} from '../components/deals/SavvyHuntExperience';
import { inferHuntCategory, resolveHuntLaunch } from '../lib/savvyHuntQuestions';
import {
  beginNewSavvyHuntSession,
  ensureSavvyHuntSessionId,
  HUNT_SESSION_FRESH_MS,
  listingsQueryDataFromSession,
  readSavvyHuntEpoch,
  readSavvyHuntSession,
  readSavvyHuntSessionId,
  writeSavvyHuntSession,
} from '../lib/savvyHuntSession';

/** Survives React Strict Mode remounts so `?q=` hydration does not double-consume boosts. */
let __localDealsLastInitUrlKey = null;

const WHEEL_SUGGESTIONS = [
  'Vintage Pokemon',
  'Broken PS5 repair flips',
  'E60 M5 exhausts',
  'Bulk camera lots',
  'Designer jackets',
  'Rare keyboards',
  'Audio systems',
  'Luxury watches',
];

const AI_OPPORTUNITIES = [
  'Gamers are panic-selling RTX cards tonight.',
  'Sneaker listings are weak after 11PM.',
  'BMW wheel demand is climbing this week.',
  'Rolex competition is unusually low.',
  'Camera auctions are ending with low bids.',
];

function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return `${m}m ${String(sec).padStart(2, '0')}s`;
}

const LocalDeals = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const restoredHuntRef = useRef(null);
  if (restoredHuntRef.current === null) {
    const urlQuery = new URLSearchParams(location.search || '').get('q');
    restoredHuntRef.current = urlQuery && String(urlQuery).trim() ? false : (readSavvyHuntSession() || false);
  }
  const restoredHunt = restoredHuntRef.current || null;
  const restoreScrollRef = useRef(restoredHunt ? restoredHunt.scrollY : null);
  const skipExtraResetRef = useRef(Boolean(restoredHunt));
  const huntEpochRef = useRef(restoredHunt?.epoch ?? readSavvyHuntEpoch());
  const huntSessionIdRef = useRef(restoredHunt?.sessionId || readSavvyHuntSessionId());
  const loadMoreAbortRef = useRef(null);
  const [huntSessionKey, setHuntSessionKey] = useState(() => huntSessionIdRef.current || 'hunt');
  const [searchInput, setSearchInput] = useState(() => restoredHunt?.searchInput || '');
  const [query, setQuery] = useState(() => restoredHunt?.query || '');
  const [categoryId, setCategoryId] = useState(() => restoredHunt?.categoryId || '');
  const [mode, setMode] = useState(() => restoredHunt?.mode || DEFAULT_DEAL_SEARCH_MODE);
  const [openHuntId, setOpenHuntId] = useState(() => restoredHunt?.openHuntId || '');
  const [huntSelections, setHuntSelections] = useState(() => restoredHunt?.huntSelections || emptySelections());
  const [huntConstraints, setHuntConstraints] = useState(() => restoredHunt?.huntConstraints || null);
  const [huntStage, setHuntStage] = useState(() => (restoredHunt ? 'results' : 'search'));
  const [huntIntent, setHuntIntent] = useState(() => restoredHunt?.huntIntent || 'browsing');
  const [showAdvancedHunt, setShowAdvancedHunt] = useState(false);
  const [packSoundOn, setPackSoundOn] = useState(() => Boolean(restoredHunt?.packSoundOn));
  const [buyerProtectionMode, setBuyerProtectionMode] = useState(() =>
    restoredHunt?.buyerProtectionMode || initialBuyerProtectionMode({ query: restoredHunt?.query || '', category: restoredHunt?.categoryId || '' })
  );
  const [showPass, setShowPass] = useState(() => Boolean(restoredHunt?.showPass));
  const [seen, setSeen] = useState(() => restoredHunt?.seen || {});
  const [boostedUsed, setBoostedUsed] = useState(() => readBestMoveUsage().used);
  const [boostedActive, setBoostedActive] = useState(() => Boolean(restoredHunt?.boostedActive));
  const [boostExhaustedOpen, setBoostExhaustedOpen] = useState(false);
  const [pendingBoostQuery, setPendingBoostQuery] = useState('');
  const [huntLaneLoadingMessage, setHuntLaneLoadingMessage] = useState(null);
  const [liveTick, setLiveTick] = useState(0);
  /** When true, avoid overwriting the hunt input (e.g. boost-exhausted modal sync). Resets on tile/wheel/URL. */
  const searchInputUserEditedRef = useRef(false);
  const lanesRef = useRef(null);
  const scrollWhenReadyRef = useRef(false);
  const loadingMoreRef = useRef(false);
  const [extraItems, setExtraItems] = useState(() => restoredHunt?.extraItems || []);
  const [pageOffset, setPageOffset] = useState(() => restoredHunt?.pageOffset || 0);
  const [hasNextPage, setHasNextPage] = useState(() => Boolean(restoredHunt?.hasNextPage));
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadMoreError, setLoadMoreError] = useState('');
  const [tierTick, bumpTier] = useReducer((n) => n + 1, 0);
  void tierTick;
  const { intent: smartIntent } = useSearchIntent();
  const hasSearchContext = Boolean(query || categoryId);

  const subscriptionTier = getEffectiveSubscriptionTier();
  const { effectiveMultiplier } = useSavvyMultiplier();
  const quickSnipesBoostTier = getTierForQuickSnipesBoost();
  const tierInfo = getAdvantageTier(subscriptionTier);
  const tierLabel = isBetaTester() ? FOUNDING_TESTER_BADGE : tierInfo.label;
  useEffect(() => {
    const bump = () => bumpTier();
    window.addEventListener('f10:subscription-tier-updated', bump);
    window.addEventListener(DEV_SUBSCRIPTION_TOOLS_EVENT, bump);
    return () => {
      window.removeEventListener('f10:subscription-tier-updated', bump);
      window.removeEventListener(DEV_SUBSCRIPTION_TOOLS_EVENT, bump);
    };
  }, []);

  useEffect(() => subscribeBestMoveUsage((usage) => {
    setBoostedUsed(usage.used);
  }), []);

  useEffect(() => {
    void refreshBestMoveUsageFromServer();
  }, []);

  /** Consumes one boosted credit when capped; returns whether boosted mode is on. */
  const tryConsumeBoostedCredit = useCallback(async () => {
    const tier = getTierForQuickSnipesBoost();
    const cap = getBestMoveBoostedCap(tier);
    if (!Number.isFinite(cap)) {
      const result = await consumeBestMoveCreditServer();
      setBoostedActive(Boolean(result.ok));
      return Boolean(result.ok);
    }
    const usage = readBestMoveUsage();
    const remaining = Math.max(0, (usage.cap ?? cap) - usage.used);
    if (remaining <= 0) {
      setBoostedActive(false);
      return false;
    }
    const result = await consumeBestMoveCreditServer();
    if (result.ok) {
      setBoostedUsed(readBestMoveUsage().used);
      setBoostedActive(true);
      return true;
    }
    setBoostedActive(false);
    return false;
  }, []);

  const runBoostedSearch = async (raw, opts = {}) => {
    const { preserveCategory = false, loadingMessage = null } = opts;
    const q = String(raw || '').trim();
    if (!q) return;
    if (!preserveCategory) setCategoryId('');
    setHuntLaneLoadingMessage(loadingMessage);
    if (await tryConsumeBoostedCredit()) {
      scrollWhenReadyRef.current = true;
      setQuery(q);
      trackLocalDealsSearch(q);
      recordSearchSignal(q);
      trackQuickSnipeSearch({ mode: 'best_move', queryLen: q.length, listingMode: 'mixed' });
      trackQuickSnipeAction('boosted_search', { queryLen: q.length, searchMode: 'best_move' });
      emitTourAction('quickSnipes', { query: q, source: 'search_bar' });
    } else {
      if (!searchInputUserEditedRef.current) {
        setSearchInput(q);
      }
      setPendingBoostQuery(q);
      setBoostExhaustedOpen(true);
      setHuntStage('customize');
    }
  };

  const runModeSearch = (raw, searchMode, opts = {}) => {
    const { preserveCategory = false, loadingMessage = null, source = 'search_bar' } = opts;
    const q = String(raw || '').trim();
    if (!q) return;
    if (!preserveCategory) setCategoryId('');
    setHuntLaneLoadingMessage(loadingMessage);
    setBoostedActive(false);
    scrollWhenReadyRef.current = true;
    setQuery(q);
    trackLocalDealsSearch(q);
    recordSearchSignal(q);
    trackQuickSnipeSearch({ mode: searchMode, queryLen: q.length, listingMode: listingModeForSearchMode(searchMode) });
    trackQuickSnipeAction(`${searchMode}_search`, { queryLen: q.length, searchMode });
    emitTourAction('quickSnipes', { query: q, source });
  };

  const executeSearch = (raw, opts = {}) => {
    const { preserveCategory = true, loadingMessage = null, source = 'search_bar', keepConstraints = false, searchMode = mode } = opts;
    if (!keepConstraints) setHuntConstraints(null);
    const q = String(raw || '').trim();
    if (!q) return;
    if (!huntSessionIdRef.current) {
      huntSessionIdRef.current = ensureSavvyHuntSessionId();
      setHuntSessionKey(huntSessionIdRef.current);
    }
    setHuntStage('hunting');
    if (searchMode === 'best_move') {
      runBoostedSearch(q, { preserveCategory, loadingMessage });
    } else {
      runModeSearch(q, searchMode, { preserveCategory, loadingMessage, source });
    }
  };

  const handleSearchModeChange = useCallback((next) => {
    setMode(next);
    writePersistedSearchMode(next);
  }, []);

  const runNormalSearch = (raw, opts = {}) => {
    const { preserveCategory = false } = opts;
    const q = String(raw || '').trim();
    if (!q) return;
    if (!preserveCategory) setCategoryId('');
    setHuntLaneLoadingMessage(null);
    setBoostedActive(false);
    setQuery(q);
    trackLocalDealsSearch(q);
    recordSearchSignal(q);
    trackQuickSnipeSearch({ mode: mode === 'best_move' ? 'normal_best_move' : mode, queryLen: q.length });
    trackQuickSnipeAction('normal_search', { queryLen: q.length, searchMode: mode });
    emitTourAction('quickSnipes', { query: q, source: 'search_bar_normal' });
  };

  useEffect(() => {
    if (location.pathname !== '/local-deals') {
      __localDealsLastInitUrlKey = null;
      return;
    }
    const sp = new URLSearchParams(location.search || '');
    const q = (sp.get('q') || '').trim();
    if (!q) return;
    const marker = `${location.pathname}${location.search}`;
    if (__localDealsLastInitUrlKey === marker) return;
    __localDealsLastInitUrlKey = marker;

    searchInputUserEditedRef.current = false;
    setSearchInput(q);
    if (!huntSessionIdRef.current) {
      huntSessionIdRef.current = ensureSavvyHuntSessionId();
      setHuntSessionKey(huntSessionIdRef.current);
    }
    setHuntStage('hunting');
    if (mode === 'best_move') {
      void tryConsumeBoostedCredit().then((allowed) => {
        if (allowed) {
          setQuery(q);
          trackQuickSnipeSearch({ mode: 'best_move', queryLen: q.length, source: 'url_redirect' });
          trackLocalDealsSearch(q);
          recordSearchSignal(q);
          emitTourAction('quickSnipes', { query: q, source: 'search_redirect' });
        } else {
          setPendingBoostQuery(q);
          setBoostExhaustedOpen(true);
          setHuntStage('customize');
        }
      });
    } else {
      setBoostedActive(false);
      setQuery(q);
      trackQuickSnipeSearch({ mode, queryLen: q.length, source: 'url_redirect', listingMode: listingModeForSearchMode(mode) });
      trackLocalDealsSearch(q);
      recordSearchSignal(q);
      emitTourAction('quickSnipes', { query: q, source: 'search_redirect' });
    }
  }, [location.pathname, location.search, tryConsumeBoostedCredit, mode]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await api.get('/entitlements/me');
        if (cancelled) return;
        syncServerEntitlementsFromApiPayload(data);
        if (data?.bestMoveUsage) applyServerBestMoveUsage(data.bestMoveUsage);
        const effective = String(data?.effectivePlan || data?.plan || '').toLowerCase();
        if (effective === 'pro') {
          setCurrentSubscriptionTier('pro');
          bumpTier();
          return;
        }
        if (effective === 'premium') {
          setCurrentSubscriptionTier('core');
          bumpTier();
          return;
        }
        setCurrentSubscriptionTier('free');
        bumpTier();
      } catch {
        if (!cancelled) {
          setCurrentSubscriptionTier('free');
          bumpTier();
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const requestedListingMode = listingModeForSearchMode(mode);
  const buyerProtectionActive = useMemo(() => {
    const probe = detectBuyerProtectionVertical({
      title: query,
      primaryCategoryName: categoryId,
    });
    return isBuyerProtectionSensitiveVertical(probe);
  }, [query, categoryId]);

  const LISTING_PAGE_SIZE = 30;
  const listings = useSearchLadderListings({
    enabled: Boolean(query || categoryId),
    query,
    categoryId: huntConstraints?.categoryId || '',
    mode,
    huntId: huntSessionIdRef.current || '',
    limit: LISTING_PAGE_SIZE,
    minPrice: huntConstraints?.minPrice || '',
    maxPrice: huntConstraints?.maxPrice || '',
    conditionIds: huntConstraints?.conditionIds || '',
    aspectFilter: huntConstraints?.aspectFilter || '',
    huntBrand: huntConstraints?.normalizedBrand || '',
    huntModel: huntConstraints?.normalizedModel || '',
    requireAuthenticity:
      buyerProtectionActive && buyerProtectionMode === BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS,
    buyerProtectionMode:
      buyerProtectionActive && buyerProtectionMode === BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS
        ? 'protected_picks'
        : '',
    initialData:
      restoredHunt && restoredHunt.query === query
        ? listingsQueryDataFromSession(restoredHunt)
        : undefined,
    staleTime:
      restoredHunt && restoredHunt.query === query && restoredHunt.fresh
        ? HUNT_SESSION_FRESH_MS
        : 0,
  });
  const listingMode = listingModeForReachedStage(mode, listings.data?.ladder) || requestedListingMode;
  const ladderExplanation = listings.data?.ladder?.explanation || null;
  const ladderStageReached = listings.data?.ladder?.stageReached || mode;

  useEffect(() => {
    if (skipExtraResetRef.current) {
      skipExtraResetRef.current = false;
      return;
    }
    setExtraItems([]);
    setPageOffset(0);
    setLoadMoreError('');
    setLoadingMore(false);
    loadingMoreRef.current = false;
  }, [query, categoryId, listingMode, huntConstraints, mode]);

  useEffect(() => {
    if (extraItems.length) return;
    setHasNextPage(Boolean(listings.data?.pagination?.hasNextPage));
  }, [listings.data, extraItems.length]);

  const wasListingsLoadingRef = useRef(false);
  useEffect(() => {
    if (wasListingsLoadingRef.current && !listings.isLoading) {
      setHuntLaneLoadingMessage(null);
    }
    wasListingsLoadingRef.current = listings.isLoading;
  }, [listings.isLoading]);

  const sourceItems = useMemo(
    () => mergeListingPages(listings.data?.normalizedItems || [], extraItems, listingKey),
    [listings.data?.normalizedItems, extraItems]
  );
  const { rankById: serverRankById } = useServerListingRanks(sourceItems);

  const allItems = useMemo(() => {
    return sourceItems.map((item) => {
      const rankRow = serverRankById?.get(listingKey(item));
      if (rankRow) {
        return applyServerRankToListing(
          {
            ...item,
            source: item.source || 'ebay',
            marketValue: item.marketValue ?? item.buyNowPrice ?? item.currentBidPrice ?? item.price ?? null,
            shippingCost: item.shippingCost ?? 0,
          },
          rankRow
        );
      }

      const baseTrustInput = trustScoreInputFromListing(item);
      const trust = evaluateTrustScore({
        ...baseTrustInput,
        imageUrl: item.imageUrl || baseTrustInput.imageUrl,
        seller: item.seller || baseTrustInput.seller,
        savvyVerifiedSeller: item.savvyVerifiedSeller ?? baseTrustInput.savvyVerifiedSeller,
      });

      const decision = evaluateBestMove({
        currentBid: item.currentBidPrice,
        buyNowPrice: item.buyNowPrice,
        marketValue: item.marketValue,
        marketConfidence: item.marketConfidence,
        trustScore: trust.trustScore,
        bidCount: item.bidCount,
        secondsRemaining: item.secondsRemaining,
        condition: item.condition,
        shippingCost: item.shippingCost,
        isAuction: item.isAuction,
        isBuyNow: item.isBuyNow,
      });

      const buyerProtection = summarizeBuyerProtection(item);
      return {
        ...item,
        source: item.source || 'ebay',
        marketValue: item.marketValue ?? item.buyNowPrice ?? item.currentBidPrice ?? item.price ?? null,
        shippingCost: item.shippingCost ?? 0,
        buyerProtection,
        dealScore: decision.dealScore,
        recommendationType: decision.recommendationType,
        recommendationReason: decision.recommendationReason,
        confidenceScore: decision.confidenceScore,
        bestMoveDecision: decision,
        trustScore: trust.trustScore,
        trustLevel: trust.trustLevel,
        aiConfidence: trust.aiConfidence,
        savvyWarningHeadline: trust.savvyWarningHeadline,
        savvyVerifiedSeller: trust.savvyVerifiedSeller,
        safeToRecommend: trust.safeToRecommend,
      };
    });
  }, [sourceItems, serverRankById]);

  const buyerProtectionFilterResult = useMemo(() => {
    if (!buyerProtectionActive) return { items: null, emptyReason: null };
    return filterListingsByBuyerProtectionMode(allItems, buyerProtectionMode);
  }, [allItems, buyerProtectionActive, buyerProtectionMode]);

  const visibleItems = useMemo(() => {
    const sorted = [...allItems];
    let next;
    if (mode === 'best_move') {
      const weight = { buy_now_better: 4, auction_better: 3, wait_and_watch: 2, pass: 1 };
      if (sorted.some((x) => x.packFill)) {
        sorted.sort(
          (a, b) =>
            Number(Boolean(b.packFill?.verifiedBestMove)) - Number(Boolean(a.packFill?.verifiedBestMove)) ||
            (Number(a.packFill?.order) || 0) - (Number(b.packFill?.order) || 0)
        );
        next = sorted;
      } else if (sorted.some((x) => x.serverRanked)) {
        sorted.sort(
          (a, b) =>
            (Number(a.rankPosition) || 999) - (Number(b.rankPosition) || 999) ||
            (Number(b.rankScore) || 0) - (Number(a.rankScore) || 0)
        );
        next = showPass ? sorted : sorted.filter((x) => x.recommendationType !== 'pass');
      } else {
        sorted.sort(
          (a, b) =>
            (weight[b.recommendationType] || 0) - (weight[a.recommendationType] || 0) ||
            (Number(b.trustScore) || 0) - (Number(a.trustScore) || 0) ||
            (boostedActive
              ? ((subscriptionTier === 'pro' || subscriptionTier === 'elite' ? 22 : subscriptionTier === 'core' ? 10 : 0) + (Number(b.trustScore) || 0) / 12)
                - ((subscriptionTier === 'pro' || subscriptionTier === 'elite' ? 22 : subscriptionTier === 'core' ? 10 : 0) + (Number(a.trustScore) || 0) / 12)
              : 0) ||
            (Number(b.confidenceScore) || 0) - (Number(a.confidenceScore) || 0)
        );
        next = showPass ? sorted : sorted.filter((x) => x.recommendationType !== 'pass');
      }
    } else {
      next = sorted;
    }
    const intentFiltered = filterItemsByIntent(next, smartIntent, {
      title: 'title',
      tags: 'tags',
      category: 'categoryId',
      trust: 'trustScore',
      bestMove: 'recommendationType',
      price: 'buyNowPrice',
      secondsRemaining: 'secondsRemaining',
    });
    let result = applyIntentPoolFallback(next, intentFiltered, 0).items;
    if (buyerProtectionActive && buyerProtectionFilterResult.items) {
      const allowed = new Set(buyerProtectionFilterResult.items.map((row) => listingKey(row)));
      result = result.filter((row) => allowed.has(listingKey(row)));
    }
    return result;
  }, [
    allItems,
    boostedActive,
    mode,
    showPass,
    smartIntent,
    subscriptionTier,
    buyerProtectionActive,
    buyerProtectionFilterResult.items,
  ]);

  const quickSnipesRanked = useMemo(
    () => rankQuickSnipeListings(visibleItems, 0),
    [visibleItems]
  );

  const loadMoreOpportunities = useCallback(async () => {
    if (loadingMoreRef.current || !hasNextPage || (!query && !categoryId)) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    setLoadMoreError('');
    const offset = pageOffset + LISTING_PAGE_SIZE;
    const sessionId = huntSessionIdRef.current;
    const epoch = huntEpochRef.current;
    loadMoreAbortRef.current?.abort();
    const controller = new AbortController();
    loadMoreAbortRef.current = controller;
    try {
      const data = await ebayService.searchItems({
        q: query || undefined,
        categoryId: huntConstraints?.categoryId || undefined,
        listingMode,
        limit: LISTING_PAGE_SIZE,
        offset,
        ...(huntConstraints?.minPrice ? { minPrice: huntConstraints.minPrice } : {}),
        ...(huntConstraints?.maxPrice ? { maxPrice: huntConstraints.maxPrice } : {}),
        ...(huntConstraints?.conditionIds ? { conditionIds: huntConstraints.conditionIds } : {}),
        ...(huntConstraints?.aspectFilter ? { aspectFilter: huntConstraints.aspectFilter } : {}),
        ...(huntConstraints?.normalizedBrand ? { huntBrand: huntConstraints.normalizedBrand } : {}),
        ...(huntConstraints?.normalizedModel ? { huntModel: huntConstraints.normalizedModel } : {}),
        ...(huntSessionIdRef.current ? { huntId: huntSessionIdRef.current, ladderStage: 'load_more' } : {}),
      }, { signal: controller.signal });
      if (controller.signal.aborted) return;
      if (huntSessionIdRef.current !== sessionId || huntEpochRef.current !== epoch) return;
      const incoming = data?.normalizedItems || data?.items || [];
      setExtraItems((prev) => {
        const first = listings.data?.normalizedItems || [];
        const merged = mergeListingPages(mergeListingPages(first, prev, listingKey), incoming, listingKey);
        const firstKeys = new Set(first.map((item) => listingKey(item)));
        return merged.filter((item) => !firstKeys.has(listingKey(item)));
      });
      setPageOffset(offset);
      setHasNextPage(Boolean(data?.pagination?.hasNextPage) && incoming.length > 0);
    } catch (error) {
      if (controller.signal.aborted || error?.code === 'ERR_CANCELED' || error?.name === 'CanceledError') return;
      if (huntSessionIdRef.current !== sessionId || huntEpochRef.current !== epoch) return;
      setLoadMoreError(ebayFriendlyMessage(error));
    } finally {
      if (huntSessionIdRef.current === sessionId && huntEpochRef.current === epoch) {
        loadingMoreRef.current = false;
        setLoadingMore(false);
      }
    }
  }, [hasNextPage, query, categoryId, pageOffset, listingMode, listings.data, huntConstraints]);

  const localBestMove = useMemo(() => {
    if (mode !== 'best_move') return null;
    const dual = selectTripleBestMoves(visibleItems, { query, category: categoryId, liveTick: 0 });
    const slot = [dual.auction, dual.buyNow, dual.resell]
      .filter((candidate) => candidate.qualifying && candidate.row?.genuine && candidate.item)
      .sort((a, b) => (b.score || 0) - (a.score || 0))[0];
    if (!slot?.item || !isBestMoveDisplayable(slot.item, { requireTrust: true, log: false })) return null;
    const trust = Number(slot.item.trustScore);
    return {
      item: slot.item,
      savings: slot.savings,
      savingsPct: slot.savingsPct,
      trustScore: Number.isFinite(trust) ? trust : 0,
      confidence: getConfidenceLabel(Number.isFinite(trust) ? trust : 0),
      pickReason: buildSelectionReason(slot.row, { isFallback: false }),
      source: 'quick_snipes',
      isFallback: false,
      kind: 'best_move',
      extraordinary: Boolean(slot.marketCredible && slot.savingsPct >= 18),
      marketCredible: slot.marketCredible,
      message: '',
    };
  }, [mode, visibleItems, categoryId, query]);

  const needsExternalFallback = false;

  const externalFallbackQuery = useQuery({
    queryKey: ['quickSnipesBestMoveFallback', query, categoryId],
    enabled: needsExternalFallback,
    queryFn: () => resolveQuickSnipesBestMove({ query, category: categoryId, primaryItems: [], liveTick }),
    staleTime: 60_000,
  });

  const fallbackBestMove = localBestMove || externalFallbackQuery.data || null;

  useEffect(() => {
    if (restoreScrollRef.current == null) return undefined;
    if (huntStage !== 'results') return undefined;
    const y = restoreScrollRef.current;
    restoreScrollRef.current = null;
    const frame = requestAnimationFrame(() => {
      window.scrollTo(0, y);
    });
    return () => cancelAnimationFrame(frame);
  }, [huntStage, visibleItems.length]);

  useEffect(() => {
    if (huntStage !== 'results' || !query) return undefined;
    const epoch = huntEpochRef.current;
    const sessionId = huntSessionIdRef.current || ensureSavvyHuntSessionId();
    huntSessionIdRef.current = sessionId;
    const persist = () => {
      if (huntEpochRef.current !== epoch || huntSessionIdRef.current !== sessionId) return;
      const firstPage = listings.data?.normalizedItems || [];
      if (!firstPage.length && !extraItems.length) return;
      writeSavvyHuntSession({
        epoch,
        sessionId,
        huntStage,
        searchInput,
        query,
        categoryId,
        mode,
        huntIntent,
        huntSelections,
        huntConstraints,
        openHuntId,
        buyerProtectionMode,
        boostedActive,
        showPass,
        packSoundOn,
        extraItems,
        pageOffset,
        hasNextPage,
        items: firstPage.length ? firstPage : extraItems,
        ladder: listings.data?.ladder || null,
        pagination: listings.data?.pagination || { hasNextPage },
        listingsStale: Boolean(listings.data?.stale),
        scrollY: window.scrollY,
        seen,
        showAllSnipes: Boolean(readSavvyHuntSession()?.showAllSnipes),
        fetchedAt: listings.dataUpdatedAt > 0
          ? listings.dataUpdatedAt
          : (restoredHunt?.query === query ? restoredHunt.fetchedAt : Date.now()),
      });
    };
    persist();
    let scrollTimer = 0;
    const onScroll = () => {
      window.clearTimeout(scrollTimer);
      scrollTimer = window.setTimeout(persist, 180);
    };
    const onHide = () => persist();
    window.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('pagehide', onHide);
    document.addEventListener('visibilitychange', onHide);
    return () => {
      window.clearTimeout(scrollTimer);
      persist();
      window.removeEventListener('scroll', onScroll);
      window.removeEventListener('pagehide', onHide);
      document.removeEventListener('visibilitychange', onHide);
    };
  }, [
    huntStage,
    searchInput,
    query,
    categoryId,
    mode,
    huntIntent,
    huntSelections,
    huntConstraints,
    openHuntId,
    buyerProtectionMode,
    boostedActive,
    showPass,
    packSoundOn,
    extraItems,
    pageOffset,
    hasNextPage,
    listings.data,
    listings.dataUpdatedAt,
    restoredHunt,
    seen,
  ]);

  useEffect(() => {
    if (restoreScrollRef.current != null) return undefined;
    if (!scrollWhenReadyRef.current || !hasSearchContext) return undefined;
    if (listings.isLoading || listings.isFetching) return undefined;
    scrollWhenReadyRef.current = false;
    const frame = requestAnimationFrame(() => {
      lanesRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
    return () => cancelAnimationFrame(frame);
  }, [
    hasSearchContext,
    listings.isLoading,
    listings.isFetching,
    listings.error,
    listings.data,
    visibleItems.length,
  ]);

  useScoutScanRegistration(
    'local-deals-fallback',
    Boolean(needsExternalFallback && externalFallbackQuery.isLoading)
  );

  useEffect(() => {
    if (!hasSearchContext) return;
    auditQuickSnipes({
      query,
      visibleCount: visibleItems.length,
      rankedCount: quickSnipesRanked.length,
      needsExternalFallback,
      fallbackSource: fallbackBestMove?.source || null,
      listingsLoading: listings.isLoading,
      listingsError: listings.error ? String(listings.error?.message || listings.error) : null,
    });
  }, [
    query,
    hasSearchContext,
    visibleItems.length,
    quickSnipesRanked.length,
    needsExternalFallback,
    fallbackBestMove?.source,
    listings.isLoading,
    listings.error,
  ]);

  useEffect(() => {
    if (!fallbackBestMove?.item) return;
    auditBestMove({
      surface: 'quick_snipes',
      source: fallbackBestMove.source,
      isFallback: Boolean(fallbackBestMove.isFallback),
      itemId: fallbackBestMove.item?.itemId || null,
      confidence: fallbackBestMove.confidence?.label || null,
    });
  }, [fallbackBestMove]);

  /** Quick Snipes: rank by deal engine; #1 is the cinematic hero deal. */
  const quickSnipesHero = useMemo(() => {
    const extract = (item) => ({
      trustScore: Number(item.trustScore) || 0,
      trustLevel: item.trustLevel,
      price: item.buyNowPrice ?? item.currentBidPrice ?? item.price,
      marketValue: item.marketValue,
      secondsRemaining: item.secondsRemaining,
    });
    const ranked = [...visibleItems]
      .map((item) => scoreListing(item, extract))
      .sort((a, b) => b.bestMoveScore - a.bestMoveScore)
      .slice(0, 5);
    return ranked[0] || null;
  }, [visibleItems]);

  const onMeaningfulView = (item, action) => {
    const key = `${item.itemId}:${action}`;
    if (seen[key]) return;
    setSeen((prev) => ({ ...prev, [key]: true }));

    if (/^(hero_|lane_)/.test(String(action || ''))) {
      trackQuickSnipeAction('deal_cta', {
        interaction: String(action || ''),
        itemId: item.itemId != null ? String(item.itemId) : '',
      });
    }
    const r = recordDealView(`ebay-${item.itemId}-${action}`);
    if (r.changed) {
      recordBattlePassXp('deal_view');
      if (r.powerPop) emitPowerToast(r.powerPop);
    }

    if (item.isAuction) {
      emitBattlePassAction('auction_scanned', {
        itemId: item.itemId,
        secondsRemaining: item.secondsRemaining,
        marketplace: 'ebay',
      });
    }
    if (item.isBuyNow) {
      emitBattlePassAction('buy_now_scanned', {
        itemId: item.itemId,
        marketplace: 'ebay',
        listingMode,
      });
    }
    if (item.recommendationType) {
      emitBattlePassAction('recommended_deal_viewed', {
        itemId: item.itemId,
        marketplace: 'ebay',
        recommendationType: item.recommendationType,
        confidenceScore: item.confidenceScore,
      });
    }
  };

  const [wheelIndex, setWheelIndex] = useState(0);
  const [activityIndex, setActivityIndex] = useState(0);

  useEffect(() => {
    if (huntStage !== 'results') return undefined;
    let id = 0;
    const start = () => {
      window.clearInterval(id);
      if (document.visibilityState === 'hidden') return;
      id = window.setInterval(() => setLiveTick((n) => n + 1), 1000);
    };
    start();
    document.addEventListener('visibilitychange', start);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', start);
    };
  }, [huntStage]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setWheelIndex((n) => (n + 1) % WHEEL_SUGGESTIONS.length);
    }, 3200);
    return () => window.clearInterval(id);
  }, []);

  const liveActivities = useMemo(() => {
    if (!visibleItems.length) {
      return [
        'Rolex just dropped below market',
        'High-trust seller listed AirPods',
        'Savvy user completed PC build',
      ];
    }
    const top = visibleItems.slice(0, 5);
    return top.flatMap((item) => {
      const title = String(item.title || 'Deal').split(' ').slice(0, 4).join(' ');
      const lines = [`Someone viewed ${title}`];
      const bids = Number(item.bidCount);
      if (item.bidCount != null && item.bidCount !== '' && Number.isFinite(bids)) {
        lines.push(`${bids} bid${bids === 1 ? '' : 's'} on ${title}`);
      }
      return lines;
    });
  }, [visibleItems]);

  useEffect(() => {
    if (!liveActivities.length) return undefined;
    const id = window.setInterval(() => {
      setActivityIndex((n) => (n + 1) % liveActivities.length);
    }, 2600);
    return () => window.clearInterval(id);
  }, [liveActivities.length]);

  const heroItem =
    mode === 'best_move'
      ? localBestMove?.item || null
      : quickSnipesHero?.item || fallbackBestMove?.item || null;
  const heroPrice = heroItem ? Number(heroItem.buyNowPrice ?? heroItem.currentBidPrice ?? heroItem.price ?? 0) : 0;
  const heroEvidence = heroItem ? assessMarketEvidence(heroItem) : null;
  const heroSavings = heroEvidence?.credible ? Math.round(heroEvidence.savings) : null;
  const heroBidCount = Number(heroItem?.bidCount);
  const heroBidsKnown = heroItem != null && heroItem.bidCount != null && heroItem.bidCount !== '' && Number.isFinite(heroBidCount);
  const heroSecondsRaw = Number(heroItem?.secondsRemaining);
  const heroTimeKnown = Number.isFinite(heroSecondsRaw);
  const heroTime = heroTimeKnown ? Math.max(0, heroSecondsRaw - liveTick) : null;
  const heroSellerLabel = heroItem
    ? sellerTrustEvidenceSummary(buildSellerTrustEvidence(heroItem))
    : 'Seller —';

  useEffect(() => {
    if (huntStage !== 'hunting') return undefined;
    if (!query) return undefined;
    if (listings.isFetching || listings.isLoading) return undefined;
    if (!listings.isFetched && !listings.error) return undefined;
    if (needsExternalFallback && externalFallbackQuery.isFetching) return undefined;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (listings.error || visibleItems.length === 0 || reduceMotion) {
      setHuntStage('results');
      return undefined;
    }
    setHuntStage('delivery');
    return undefined;
  }, [
    huntStage,
    query,
    listings.isFetching,
    listings.isLoading,
    listings.isFetched,
    listings.error,
    needsExternalFallback,
    externalFallbackQuery.isFetching,
    visibleItems.length,
  ]);

  const finishDelivery = useCallback(() => {
    setHuntStage('results');
  }, []);

  const resetHuntForNewSearch = () => {
    const next = beginNewSavvyHuntSession();
    huntEpochRef.current = next.epoch;
    huntSessionIdRef.current = next.sessionId;
    restoredHuntRef.current = false;
    restoreScrollRef.current = null;
    skipExtraResetRef.current = false;
    loadMoreAbortRef.current?.abort();
    loadMoreAbortRef.current = null;
    loadingMoreRef.current = false;
    queryClient.cancelQueries({ queryKey: ['ebayListings'] });
    queryClient.removeQueries({ queryKey: ['ebayListings'] });
    queryClient.cancelQueries({ queryKey: ['quickSnipesBestMoveFallback'] });
    queryClient.removeQueries({ queryKey: ['quickSnipesBestMoveFallback'] });
    setHuntSessionKey(next.sessionId);
    setSearchInput('');
    setQuery('');
    setCategoryId('');
    setOpenHuntId('');
    setHuntSelections(emptySelections());
    setHuntConstraints(null);
    setHuntIntent('browsing');
    setBuyerProtectionMode(initialBuyerProtectionMode({ query: '', category: '' }));
    setShowAdvancedHunt(false);
    setShowPass(false);
    setSeen({});
    setBoostedActive(false);
    setExtraItems([]);
    setPageOffset(0);
    setHasNextPage(false);
    setLoadingMore(false);
    setLoadMoreError('');
    setHuntLaneLoadingMessage(null);
    setMode(DEFAULT_DEAL_SEARCH_MODE);
    writePersistedSearchMode(DEFAULT_DEAL_SEARCH_MODE);
    setHuntStage('search');
    searchInputUserEditedRef.current = false;
    if (location.search) {
      __localDealsLastInitUrlKey = '/local-deals';
      navigate('/local-deals', { replace: true });
    }
  };

  const beginCustomize = (raw) => {
    const q = String(raw || '').trim();
    if (!q) return;
    setSearchInput(q);
    setHuntSelections(emptySelections());
    setHuntConstraints(null);
    setHuntIntent('browsing');
    const inferred = inferHuntCategory(q);
    setOpenHuntId(inferred ? inferred.id : '');
    setShowAdvancedHunt(false);
    setMode(DEFAULT_DEAL_SEARCH_MODE);
    writePersistedSearchMode(DEFAULT_DEAL_SEARCH_MODE);
    setHuntStage('customize');
  };

  const launchGuidedHunt = () => {
    const built = resolveHuntLaunch(searchInput, openHuntId, huntSelections);
    if (!built.q) return;
    setHuntConstraints(built);
    executeSearch(built.q, {
      preserveCategory: true,
      keepConstraints: true,
      loadingMessage: 'Savvy Scout is hunting…',
      source: 'savvy_hunt',
    });
  };

  const launchCustomHunt = (built, category) => {
    setHuntConstraints(built);
    executeSearch(built.q, {
      preserveCategory: true,
      keepConstraints: true,
      loadingMessage: category.loadingLine,
      source: built.browseAll ? 'customize_hunt_browse_all' : 'customize_hunt',
    });
  };

  const runHunt = (raw, source = 'hunt', opts = {}) => {
    const q = String(raw || '').trim();
    if (!q) return;
    const { loadingMessage } = opts;
    searchInputUserEditedRef.current = false;
    setSearchInput(q);
    executeSearch(q, { preserveCategory: false, loadingMessage, source });
    trackQuickSnipeAction('hunt_launch', { source, searchMode: mode });
    emitTourAction('quickSnipes', { query: q, source });
  };

  return (
    <div className="min-h-screen pt-20 qscc-page">
      <div className="max-w-[1400px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
        {huntStage === 'search' ? (
          <SavvyHuntSearch
            value={searchInput}
            onChange={(value) => {
              searchInputUserEditedRef.current = true;
              setSearchInput(value);
            }}
            onSubmit={() => beginCustomize(searchInput)}
            onCategory={(category) => {
              setOpenHuntId(category.id);
              setHuntSelections(emptySelections());
              setHuntConstraints(null);
              setSearchInput((prev) => prev.trim() || category.browseQuery);
              setShowAdvancedHunt(false);
              setHuntStage('customize');
            }}
          />
        ) : null}
        {huntStage === 'customize' ? (
          <SavvyHuntCustomize
            query={searchInput}
            categoryId={openHuntId || inferHuntCategory(searchInput)?.id || ''}
            selections={huntSelections}
            onSelectionsChange={setHuntSelections}
            intent={huntIntent}
            onIntentChange={setHuntIntent}
            mode={mode}
            onModeChange={handleSearchModeChange}
            showAdvanced={showAdvancedHunt}
            onToggleAdvanced={() => setShowAdvancedHunt((open) => !open)}
            onSkip={() => {
              setHuntConstraints(null);
              setHuntSelections(emptySelections());
              setOpenHuntId('');
              setMode(DEFAULT_DEAL_SEARCH_MODE);
              writePersistedSearchMode(DEFAULT_DEAL_SEARCH_MODE);
              executeSearch(searchInput, { preserveCategory: false, source: 'savvy_hunt_skip', searchMode: DEFAULT_DEAL_SEARCH_MODE });
            }}
            onHunt={launchGuidedHunt}
          />
        ) : null}
        {huntStage === 'hunting' ? <SavvyHuntSearching query={query || searchInput} /> : null}
        {huntStage === 'delivery' ? (
          <SavvyHuntDelivery
            listingCount={visibleItems.length}
            soundOn={packSoundOn}
            onDone={finishDelivery}
            onSkip={finishDelivery}
          />
        ) : null}
        {huntStage === 'results' ? (
          <div className="savvy-hunt-results__bar">
            <div>
              <p className="savvy-hunt__kicker">The Savvy Hunt</p>
              <h2 className="text-2xl font-black text-white">{query}</h2>
              {(huntIntent === 'reselling' || huntIntent === 'restoration') ? (
                <p className="text-sm text-violet-100 mt-1">
                  Resale notes appear when sold evidence exists. Listings stay in the hunt without a market study.
                </p>
              ) : null}
            </div>
            <div className="savvy-hunt-results__actions">
              <label className="text-xs text-slate-300 inline-flex items-center gap-2">
                <input type="checkbox" checked={packSoundOn} onChange={(event) => setPackSoundOn(event.target.checked)} />
                Pack sound
              </label>
              <button type="button" className="savvy-hunt__ghost" onClick={() => setHuntStage('customize')}>Edit hunt</button>
              <button
                type="button"
                className="savvy-hunt__ghost"
                onClick={resetHuntForNewSearch}
              >
                Start another hunt
              </button>
            </div>
          </div>
        ) : null}

        {huntStage === 'results' && mode === 'best_move' && !hasSearchContext ? (
          <section className="qscc-glass rounded-2xl p-6 text-center text-slate-300">
            Run a hunt to compare the best auction and the best Buy It Now opportunity.
          </section>
        ) : null}
        {huntStage === 'results' && mode !== 'best_move' ? (
        <details className="savvy-hunt-secondary">
          <summary>Live listing spotlight</summary>
        <section className="qscc-live-hero">
          {heroItem ? (
            <>
              <img src={heroItem.imageUrl} alt={heroItem.title} className="w-full h-[420px] object-cover transition-transform duration-500 hover:scale-[1.03]" />
              <div className="qscc-hero-sweep" />
              {[0, 1, 2, 3].map((i) => (
                <span key={i} className="qscc-particle" style={{ left: `${16 + i * 22}%`, top: `${18 + (i % 2) * 26}%`, animationDelay: `${i * 0.55}s` }} />
              ))}
              <div className="absolute inset-0 z-20 p-5 sm:p-7 flex flex-col justify-between">
                <div className="flex flex-wrap items-center gap-3">
                  <span className="px-3 py-1 rounded-full text-xs font-black tracking-[0.14em] bg-rose-600/85 border border-rose-300/30">🔥 LIVE QUICK SNIPE</span>
                  {mode === 'best_move' && localBestMove?.kind === 'best_move' ? (
                    <span className="px-3 py-1 rounded-full text-xs font-black bg-amber-400/90 text-black">Best Move</span>
                  ) : null}
                  {mode === 'best_move' && localBestMove?.kind === 'closest' ? (
                    <span className="px-3 py-1 rounded-full text-xs font-black bg-cyan-300/90 text-slate-950">Closest relevant option</span>
                  ) : null}
                  <EbayAuthenticityGuaranteeBadge item={heroItem} />
                  <span className="px-3 py-1 rounded-full text-xs bg-slate-900/75 border border-white/20">{heroSellerLabel}</span>
                  {heroBidsKnown ? (
                    <span className="px-3 py-1 rounded-full text-xs bg-slate-900/75 border border-white/20">
                      {heroBidCount} bid{heroBidCount === 1 ? '' : 's'}
                    </span>
                  ) : null}
                </div>
                <div>
                  <h2 className="text-3xl sm:text-5xl font-black text-white max-w-3xl drop-shadow-2xl">{heroItem.title}</h2>
                  {heroSavings != null ? (
                    <p className="mt-2 text-xl sm:text-3xl font-black text-amber-300">SAVE ${heroSavings.toLocaleString()} RIGHT NOW</p>
                  ) : (
                    <p className="mt-2 text-xl sm:text-3xl font-black text-slate-100">
                      {heroPrice > 0 ? `$${Math.round(heroPrice).toLocaleString()}` : 'Price unavailable'}
                    </p>
                  )}
                  {heroTimeKnown && heroItem.isAuction ? (
                    <p className="mt-1 text-lg text-slate-100">Ends in {fmtTime(heroTime)}</p>
                  ) : null}
                  <div className="mt-4 flex flex-wrap gap-3">
                    <button type="button" onClick={() => { onMeaningfulView(heroItem, 'hero_buy'); window.open(heroItem.itemWebUrl || heroItem.itemUrl, '_blank', 'noopener,noreferrer'); }} className="px-5 py-3 rounded-xl font-extrabold bg-gradient-to-r from-amber-300 to-orange-500 text-black">BUY NOW</button>
                    <button type="button" onClick={() => onMeaningfulView(heroItem, 'hero_watch')} className="px-5 py-3 rounded-xl font-bold border border-sky-300/50 bg-sky-500/20 text-sky-100">WATCH</button>
                    <button type="button" onClick={() => onMeaningfulView(heroItem, 'hero_pass')} className="px-5 py-3 rounded-xl font-bold border border-slate-400/40 bg-slate-900/60 text-slate-200">PASS</button>
                  </div>
                </div>
              </div>
            </>
          ) : (
            <div className="h-[280px] flex items-center justify-center text-slate-300 text-center px-6">
              {mode === 'best_move' && hasSearchContext && !listings.isLoading && !(needsExternalFallback && externalFallbackQuery.isLoading)
                ? NO_SUITABLE_BEST_MOVE_MESSAGE
                : 'Run a hunt to activate live hero deal.'}
            </div>
          )}
        </section>
        </details>
        ) : null}

        {huntStage === 'results' ? (
        <details className="savvy-hunt-secondary">
          <summary>Savvy Radar, reports, and the full hunt editor</summary>
          <div className="mt-4 space-y-8">
          <DealPhilosophyBanner lane="quickSnipes" className="text-left" />
          <GlobalSmartSearch scope="quick-snipes" listLoading={Boolean(hasSearchContext && listings.isLoading)} />
          <p className="text-xs text-slate-300">
            <span key={boostedUsed} className="f10-best-move-usage">{formatBestMoveUsageLine(quickSnipesBoostTier)}</span>
            <span className="mx-2 opacity-50">·</span>
            ⚡ {tierLabel} · {effectiveMultiplier.toFixed(2)}× Savvy earnings multiplier
          </p>
        <CustomizeYourHunt
          mode={mode}
          onModeChange={handleSearchModeChange}
          selections={huntSelections}
          onSelectionsChange={setHuntSelections}
          openCategoryId={openHuntId}
          onOpenCategory={(id) => {
            setOpenHuntId(id);
            setHuntSelections((prev) => ({
              minPrice: prev.minPrice || '',
              maxPrice: prev.maxPrice || '',
              conditionIds: prev.conditionIds || '',
            }));
          }}
          onHunt={launchCustomHunt}
        />
          </div>
        </details>
        ) : null}

        <section ref={lanesRef} className="space-y-4">
          {huntStage === 'results' && hasSearchContext && buyerProtectionActive ? (
            <BuyerProtectionFilterBar
              mode={buyerProtectionMode}
              recommendedMode={BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS}
              emptyReason={
                visibleItems.length === 0 ? buyerProtectionFilterResult.emptyReason : null
              }
              onChange={(nextMode) => {
                setBuyerProtectionMode(nextMode);
                writeBuyerProtectionFilterMode(nextMode);
              }}
            />
          ) : null}
        {huntStage === 'results' && hasSearchContext ? (
            <QuickSnipesSavvyResults
              key={huntSessionKey}
              loading={Boolean(listings.isLoading || (needsExternalFallback && externalFallbackQuery.isLoading))}
              items={visibleItems}
              liveTick={liveTick}
              mode={mode}
              showPass={showPass}
              setShowPass={setShowPass}
              runHunt={runHunt}
              onMeaningfulView={onMeaningfulView}
              fallbackBestMove={mode === 'best_move' ? fallbackBestMove : null}
              searchQuery={query}
              category={categoryId}
              hasMore={hasNextPage}
              loadingMore={loadingMore}
              loadMoreError={loadMoreError}
              onLoadMore={loadMoreOpportunities}
              resultsStale={Boolean(listings.data?.stale)}
              searchFailed={Boolean(listings.error)}
            />
          ) : null}
        </section>

        {huntStage === 'results' && listings.isLoading && hasSearchContext && visibleItems.length === 0 ? (
          <LoadingState
            variant="inline"
            label={huntLaneLoadingMessage || 'Scanning live market lanes…'}
            className="text-left items-stretch qscc-glass border-slate-600/40"
          />
        ) : null}
        {huntStage === 'results' && listings.error ? (
          <ErrorState
            title="Market search unavailable"
            description="We couldn’t reach listings right now. Check your connection or try again."
            error={listings.error}
            onRetry={() => void listings.refetch()}
            retryLabel="Retry search"
            className="text-left items-stretch"
          />
        ) : null}
        {huntStage === 'results' && !listings.isLoading && !listings.error && hasSearchContext && visibleItems.length === 0 && !fallbackBestMove && !externalFallbackQuery.isLoading ? (
          <div className="qscc-glass border border-slate-600/40 rounded-2xl p-5 sm:p-6 space-y-4" data-hunt-section="no-results">
            <div className="rounded-xl border border-amber-400/35 bg-amber-500/10 px-4 py-4">
              <div className="text-xs font-black tracking-[0.2em] uppercase text-amber-200 mb-2">Savvy Scout scanning</div>
              <h4 className="text-xl font-black text-white">
                No suitable verified listings remained for this hunt.
              </h4>
              <p className="text-sm text-slate-200 mt-2">
                Your filters were kept. Market Awareness below is non-live guidance. You can create a Deal Alert or start a different hunt.
              </p>
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {[
                { label: "🔥 Trending Gaming", q: "ps5 gaming pc deals" },
                { label: "🔥 Trending Tech", q: "iphone airpods apple watch deals" },
                { label: "🔥 Trending Automotive", q: "bmw wheels b58 exhaust deals" },
              ].map((x) => (
                <button
                  key={x.label}
                  type="button"
                  className="rounded-xl border border-violet-400/30 bg-violet-500/10 px-4 py-3 text-left text-sm font-bold text-violet-100 hover:bg-violet-500/15"
                  onClick={() => runHunt(x.q, "emergency_wow", { loadingMessage: `Launching ${x.label.replace("🔥 ", "")} hunt...` })}
                >
                  {x.label}
                </button>
              ))}
            </div>
            <div>
              <button type="button" className="f10-state__retry" onClick={() => void listings.refetch()}>
                Refresh results
              </button>
            </div>
          </div>
        ) : null}

        {huntStage === 'results' && hasSearchContext && ladderExplanation ? (
          <div data-hunt-section="ladder">
            <SearchLadderStatus
              explanation={ladderExplanation}
              query={query}
              showDealAlert={ladderStageReached === 'market_awareness' || visibleItems.length === 0}
            />
          </div>
        ) : null}
        {huntStage === 'results' && hasSearchContext && query ? (
          <div data-hunt-section="market-awareness">
            <MarketAwarenessPanel query={query} category={categoryId} items={visibleItems} />
          </div>
        ) : null}

        {huntStage === 'results' ? (
        <details className="savvy-hunt-secondary">
          <summary>Market notes</summary>
          <div className="mt-4 space-y-6">
        <section className="qscc-glass rounded-2xl p-5 sm:p-6">
          <h3 className="text-2xl font-black text-white mb-4">{SCOUT_LABELS.opportunities}</h3>
          <div className="grid gap-3 md:grid-cols-2">
            {AI_OPPORTUNITIES.map((line, idx) => (
              <motion.div key={line} className="qscc-opportunity-card rounded-xl p-4 text-violet-100" animate={{ opacity: [0.88, 1, 0.88] }} transition={{ duration: 2.4, repeat: Infinity, delay: idx * 0.18 }}>
                {line}
              </motion.div>
            ))}
          </div>
        </section>

        <section className="qscc-wheel rounded-2xl p-5 sm:p-6">
          <h3 className="text-2xl font-black text-white mb-3">🎲 What if you searched...</h3>
          <AnimatePresence mode="wait">
            <motion.button
              key={WHEEL_SUGGESTIONS[wheelIndex]}
              type="button"
              onClick={() =>
                runHunt(WHEEL_SUGGESTIONS[wheelIndex], 'opportunity_wheel', { ebayCategoryId: '' })
              }
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              className="text-left text-lg sm:text-2xl font-black text-amber-200"
            >
              {WHEEL_SUGGESTIONS[wheelIndex]}
            </motion.button>
          </AnimatePresence>
          <p className="text-sm text-slate-200 mt-2">Tap to launch this hunt instantly.</p>
        </section>
          </div>
        </details>
        ) : null}

        {huntStage === 'results' && !hasSearchContext && !listings.isLoading ? (
          <EmptyState
            title="Pick a hunt to start"
            description="Choose a category shortcut or type a query — we’ll scan live lanes for Quick Snipes."
            className="text-left items-stretch qscc-glass border-slate-600/40"
          />
        ) : null}
        {boostExhaustedOpen ? (
          <div
            className="fixed inset-0 z-[120] flex items-center justify-center bg-black/75 px-4"
            role="presentation"
            onClick={() => setBoostExhaustedOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="boost-exhausted-title"
              className="max-w-md w-full rounded-2xl border border-amber-400/40 bg-gray-900 p-6 shadow-2xl"
              onClick={(e) => e.stopPropagation()}
            >
              <h2 id="boost-exhausted-title" className="text-lg font-extrabold text-amber-100 mb-3">
                Daily Best Move limit reached
              </h2>
              <p className="text-sm text-gray-300 leading-relaxed mb-2">
                {getBestMoveUpgradePrompt(quickSnipesBoostTier) ||
                  "You're out of Best Moves today. Continue with normal search or upgrade for more."}
              </p>
              <p className="text-xs text-slate-400 mb-6">
                {formatBestMoveUsageLine(quickSnipesBoostTier)}
              </p>
              <div className="flex flex-col sm:flex-row gap-3 justify-end">
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-lg border border-gray-500 text-gray-100 font-semibold hover:bg-gray-800"
                  onClick={() => {
                    const q = pendingBoostQuery.trim();
                    setBoostExhaustedOpen(false);
                    setPendingBoostQuery("");
                    runNormalSearch(q);
                  }}
                >
                  Continue Normal Search
                </button>
                <button
                  type="button"
                  className="px-4 py-2.5 rounded-lg bg-gradient-to-r from-amber-400 to-purple-600 text-gray-900 font-extrabold hover:brightness-105"
                  onClick={() => {
                    setBoostExhaustedOpen(false);
                    setPendingBoostQuery("");
                    trackUpgradeClicked("quick_snipes_boost_exhausted", {
                      trigger: "boost_exhausted",
                    });
                    navigate("/premium?trigger=boost_exhausted");
                  }}
                >
                  Upgrade
                </button>
              </div>
            </div>
          </div>
        ) : null}

        {huntStage === 'results' ? <div className="fixed bottom-5 right-5 z-40 max-w-sm">
          <AnimatePresence mode="wait">
            <motion.div
              key={`${activityIndex}-${liveActivities[activityIndex]}`}
              initial={{ opacity: 0, y: 16, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.97 }}
              className="rounded-xl border border-fuchsia-400/40 bg-slate-950/85 px-4 py-3 text-sm text-fuchsia-100 shadow-[0_0_24px_rgba(217,70,239,0.25)]"
            >
              🚨 {liveActivities[activityIndex]}
            </motion.div>
          </AnimatePresence>
        </div> : null}
      </div>
    </div>
  );
};

export default LocalDeals;
