import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { ChevronDown, ChevronUp } from "lucide-react";
import { useAuth } from "../../context/AuthContext";
import { useSavvyPoints } from "../../store/savvyStore";
import {
  WALLET_AWARD_EVENT,
  getWalletSnapshot,
  setSoundMuted,
  isSoundMuted,
} from "../../lib/pointsEngine";
import { playSavvyWalletSound, playUiClick } from "../../lib/savvyWalletSound";
import { formatSavvyMultiplierLabel } from "../../lib/savvyMultiplierBarView";
import { openCamoLocker } from "../../lib/camoLockerBus";
import { openContractsHub } from "../../lib/contractsBus";
import { POWER_TOAST_EVENT } from "../../lib/final10PowerFeedback";
import { FTUE_ACTION_EVENT } from "../../lib/ftueConfig";
import {
  hasSeenFirstPoints,
  remainingStatusRewardActions,
  statusRewardReminderCopy,
} from "../../lib/firstRunNoticeSession";
import { useMediaQuery } from "../../hooks/useMediaQuery";
import { SCOUT_COPY } from "../../config/savvyScoutBranding";
import ActiveBoostsBar from "../inventory/ActiveBoostsBar";
import SavvyMultiplierBreakdown from "./SavvyMultiplierBreakdown";
import SavvyCashbackPreview from "./SavvyCashbackPreview";
import { useActiveBoosts } from "../../hooks/useActiveBoosts";
import savvyCoin from "../../assets/savvy-points-coin.png";
import "../../styles/SavvyWalletBubble.css";

const MOBILE_MQ = "(max-width: 767px), (max-height: 500px) and (hover: none) and (pointer: coarse)";
const WALLET_PREFERENCE_KEY = "f10:savvy-wallet-expanded:";

function readExpandedPreference(key) {
  try {
    const saved = key && window.localStorage.getItem(key);
    if (saved === "true" || saved === "false") return saved === "true";
  } catch {
    // The wallet is still usable if browser storage is unavailable.
  }
  return null;
}

const TIER_BANDS = [
  { id: "rookie", label: "Rookie Saver", min: 0, max: 500 },
  { id: "hunter", label: "Deal Hunter", min: 500, max: 2500 },
  { id: "sniper", label: "Savvy Sniper", min: 2500, max: 8000 },
  { id: "elite", label: "Elite Earner", min: 8000, max: 25000 },
  { id: "legend", label: "Market Legend", min: 25000, max: 1e12 },
];

function tierProgress(savvyPoints) {
  const pts = Math.max(0, Number(savvyPoints) || 0);
  const last = TIER_BANDS[TIER_BANDS.length - 1];
  if (pts >= last.min) {
    return { band: last, pct: 100 };
  }
  const band = TIER_BANDS.find((b) => pts >= b.min && pts < b.max) || TIER_BANDS[0];
  const span = band.max - band.min;
  const pct = span > 0 ? Math.round(((pts - band.min) / span) * 100) : 100;
  return { band, pct: Math.min(100, Math.max(0, pct)) };
}

function formatSavvy(n) {
  const x = Math.round(Number(n) || 0);
  return x.toLocaleString();
}

function WalletCoin({ className }) {
  return <img className={`savvy-wallet-coin ${className}`} src={savvyCoin} alt="" draggable={false} />;
}

function WalletView({ kind, visible, children, id }) {
  return (
    <div
      id={id}
      className={`savvy-wallet-view savvy-wallet-view--${kind}`}
      aria-hidden={visible ? undefined : true}
      inert={visible ? undefined : ""}
    >
      <div className="savvy-wallet-view-content">{children}</div>
    </div>
  );
}

function defaultOrigin() {
  if (typeof window === "undefined") return { x: 120, y: 120 };
  return { x: window.innerWidth - 100, y: window.innerHeight * 0.35 };
}

function FlyingCoin({ coin, targetRect, reduceMotion, onDone }) {
  const from = coin.origin || defaultOrigin();
  const w = typeof window !== "undefined" ? window.innerWidth : 800;
  const h = typeof window !== "undefined" ? window.innerHeight : 600;
  const tx = targetRect ? targetRect.left + targetRect.width / 2 : w - 72;
  const ty = targetRect ? targetRect.top + targetRect.height / 2 : h - 120;
  const midX = (from.x + tx) / 2;
  const midY = Math.min(from.y, ty) - 120;

  return (
    <motion.div
      className={`savvy-fly-coin savvy-fly-coin--${coin.rarity}`}
      initial={{ left: from.x, top: from.y, scale: 0.45, opacity: 0 }}
      animate={
        reduceMotion
          ? { left: tx, top: ty, scale: 1, opacity: 0.9 }
          : { left: [from.x, midX, tx], top: [from.y, midY, ty], scale: [0.5, 1.05, 1], opacity: [0, 1, 0.92] }
      }
      transition={
        reduceMotion
          ? { duration: 0.2, ease: "easeOut" }
          : { duration: 0.88, ease: [0.22, 0.82, 0.22, 1], times: [0, 0.42, 1] }
      }
      onAnimationComplete={onDone}
      style={{
        position: "fixed",
        width: 44,
        height: 44,
        marginLeft: -22,
        marginTop: -22,
        zIndex: 2147483600,
        pointerEvents: "none",
      }}
    >
      <span className="savvy-fly-coin-inner">✦</span>
      <motion.span
        className="savvy-fly-coin-tag"
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        exit={{ opacity: 0 }}
      >
        +{coin.amount}
      </motion.span>
    </motion.div>
  );
}

function WalletBody({
  band,
  pct,
  displaySavvy,
  lifetimeEarned,
  multLabel,
  multFlash,
  streak,
  floatLabel,
  reduceMotion,
  mergedRecent,
  drawerOpen,
  toggleDrawer,
  muted,
  toggleMute,
  wallet,
  onMinimize,
  statusRewardCopy,
}) {
  return (
    <>
      <motion.div
        className="savvy-wallet-sheet-handle"
        drag="y"
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={0.12}
        onDragEnd={(_, info) => {
          if (info.offset.y > 48 || info.velocity.y > 320) {
            onMinimize();
          }
        }}
        aria-hidden
      />

      <motion.div
        className="savvy-wallet-sheet-inner"
        initial={reduceMotion ? false : { opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 32 }}
      >
        <motion.div
          className="savvy-wallet-sheet-scroll"
          initial={reduceMotion ? false : { opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ type: "spring", stiffness: 340, damping: 28, delay: 0.02 }}
        >
          <motion.div
            className="savvy-wallet-sheet-body"
            initial={reduceMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.2, delay: 0.04 }}
          >
            <motion.div
              className="savvy-wallet-hd"
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: 0.05 }}
            >
              <motion.div
                className="savvy-wallet-title-row"
                initial={reduceMotion ? false : { opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2, delay: 0.06 }}
              >
                <WalletCoin className="savvy-wallet-ico" />
                <span className="savvy-wallet-title">Savvy Wallet</span>
              </motion.div>
              <motion.div
                className="savvy-wallet-badge-tier"
                title="Rank"
                initial={reduceMotion ? false : { scale: 0.92, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                transition={{ type: "spring", stiffness: 400, damping: 24, delay: 0.08 }}
              >
                {band.label}
              </motion.div>
            </motion.div>

            <motion.div
              className="savvy-wallet-balance"
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ type: "spring", stiffness: 320, damping: 26, delay: 0.07 }}
            >
              <motion.span
                key={displaySavvy}
                initial={reduceMotion ? undefined : { opacity: 0.65, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="savvy-wallet-balance-num"
              >
                {formatSavvy(displaySavvy)}
              </motion.span>
              <span className="savvy-wallet-balance-sub">Savvy</span>
            </motion.div>

            <AnimatePresence>
              {floatLabel ? (
                <motion.div
                  key={floatLabel.text}
                  className={`savvy-wallet-float-lbl savvy-wallet-float-lbl--${floatLabel.rarity}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: -6 }}
                  exit={{ opacity: 0, y: -22 }}
                >
                  {floatLabel.text}
                  {floatLabel.rarity === "LEGENDARY" ? (
                    <span className="savvy-wallet-float-epic"> — LEGENDARY FIND</span>
                  ) : null}
                </motion.div>
              ) : null}
            </AnimatePresence>

            <motion.div
              className="savvy-wallet-meta"
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: 0.09 }}
            >
              <div className="savvy-wallet-meta-row">
                <span className="savvy-wallet-meta-k">Final multiplier</span>
                <span className={`savvy-wallet-meta-v ${multFlash ? "is-hot" : ""}`}>{multLabel}</span>
              </div>
              <SavvyMultiplierBreakdown compact className="savvy-wallet-mult-breakdown" />
              <div className="savvy-wallet-meta-row">
                <span className="savvy-wallet-meta-k">Streak</span>
                <span className="savvy-wallet-meta-v">
                  🔥 {streak} day{streak === 1 ? "" : "s"}
                </span>
              </div>
            </motion.div>

            <motion.div
              className="savvy-wallet-progress"
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: 0.1 }}
            >
              <motion.div
                className="savvy-wallet-progress-label"
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.11 }}
              >
                <span>Next tier</span>
                <span>{pct}%</span>
              </motion.div>
              <div className="savvy-wallet-progress-track">
                <motion.div
                  className="savvy-wallet-progress-fill"
                  initial={false}
                  animate={{ width: `${pct}%` }}
                  transition={{ type: "spring", stiffness: 120, damping: 18 }}
                />
              </div>
            </motion.div>

            <motion.div
              className="savvy-wallet-mini-feed"
              initial={reduceMotion ? false : { opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.22, delay: 0.12 }}
            >
              <div className="savvy-wallet-feed-hd">Recent</div>
              <ul className="savvy-wallet-feed-list">
                {mergedRecent.map((r, i) => (
                  <motion.li
                    key={r.id}
                    className={`savvy-wallet-feed-item savvy-wallet-feed-item--${String(r.rarity || "NORMAL").toLowerCase()}`}
                    initial={reduceMotion ? false : { opacity: 0, x: -8 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ duration: 0.18, delay: 0.13 + i * 0.04 }}
                  >
                    <span className="savvy-wallet-feed-amt">
                      {(r.sign ?? 1) < 0 ? "-" : "+"}
                      {r.amount}
                    </span>
                    <span className="savvy-wallet-feed-type">
                      {r.headline || String(r.type || "").replace(/_/g, " ")}
                    </span>
                  </motion.li>
                ))}
                {mergedRecent.length === 0 ? (
                  <li className="savvy-wallet-feed-empty">{SCOUT_COPY.wallet.feedEmpty}</li>
                ) : null}
              </ul>
            </motion.div>

            <SavvyCashbackPreview />

            {statusRewardCopy ? (
              <div className="savvy-wallet-status-reward" role="status">
                {statusRewardCopy}
              </div>
            ) : null}

            <motion.div
              className="savvy-wallet-actions"
              initial={reduceMotion ? false : { opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.2, delay: 0.14 }}
            >
              <button
                type="button"
                className="savvy-wallet-btn"
                onClick={() => openCamoLocker({ source: "wallet_panel" })}
              >
                Camo Locker
              </button>
              <button
                type="button"
                className="savvy-wallet-btn"
                onClick={() => openContractsHub({ appId: "final10", source: "wallet_panel" })}
              >
                Contracts
              </button>
              <button type="button" className="savvy-wallet-btn" onClick={toggleDrawer} aria-expanded={drawerOpen}>
                {drawerOpen ? "Hide stats" : "Earnings detail"}
              </button>
              <button
                type="button"
                className="savvy-wallet-btn savvy-wallet-btn--ghost"
                onClick={toggleMute}
                aria-pressed={muted}
              >
                {muted ? "Unmute" : "Mute"}
              </button>
            </motion.div>

            {drawerOpen ? (
              <motion.div
                className="savvy-wallet-drawer"
                initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                transition={{ duration: 0.22 }}
              >
                <motion.div
                  className="savvy-wallet-stat"
                  initial={reduceMotion ? false : { opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.05 }}
                >
                  <span className="savvy-wallet-stat-k">Biggest win today</span>
                  <span className="savvy-wallet-stat-v">{formatSavvy(wallet.biggestTodayAmount || 0)}</span>
                </motion.div>
                <motion.div
                  className="savvy-wallet-stat"
                  initial={reduceMotion ? false : { opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.08 }}
                >
                  <span className="savvy-wallet-stat-k">Lifetime earned</span>
                  <span className="savvy-wallet-stat-v">{formatSavvy(lifetimeEarned || 0)}</span>
                </motion.div>
                <motion.div
                  className="savvy-wallet-stat"
                  initial={reduceMotion ? false : { opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.11 }}
                >
                  <span className="savvy-wallet-stat-k">Total saved (est.)</span>
                  <span className="savvy-wallet-stat-v">${formatSavvy(wallet.totalSavedEstimate || 0)}</span>
                </motion.div>
                <motion.div
                  className="savvy-wallet-stat"
                  initial={reduceMotion ? false : { opacity: 0, x: -6 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.14 }}
                >
                  <span className="savvy-wallet-stat-k">Projected monthly savings</span>
                  <span className="savvy-wallet-stat-v">${formatSavvy(wallet.projectedMonthlySavings || 0)}</span>
                </motion.div>
                <p className="savvy-wallet-drawer-note">
                  Estimates blend Savvy you earn here with typical deal deltas — not financial advice.
                </p>
              </motion.div>
            ) : null}
          </motion.div>
        </motion.div>
      </motion.div>
    </>
  );
}

export default function SavvyWalletBubble() {
  const { user } = useAuth();
  if (!user) return null;
  const accountId = user._id || user.id;
  return <SavvyWallet key={accountId} preferenceKey={accountId ? `${WALLET_PREFERENCE_KEY}${accountId}` : null} />;
}

function SavvyWallet({ preferenceKey }) {
  const {
    displaySavvy,
    multiplier,
    streak,
    recentFeed,
    savvyPoints: canonicalSavvy,
    lifetimeEarned,
  } = useSavvyPoints();
  const isMobile = useMediaQuery(MOBILE_MQ);
  const rootRef = useRef(null);
  const chevronRef = useRef(null);
  const reduceMotion = useReducedMotion();
  const activeBoosts = useActiveBoosts(true);
  const [wallet, setWallet] = useState(() => getWalletSnapshot());
  const [expandPreference, setExpandPreference] = useState(() => readExpandedPreference(preferenceKey));
  const expanded = expandPreference ?? !isMobile;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [muted, setMuted] = useState(() => isSoundMuted());
  const [pulse, setPulse] = useState(false);
  const [multFlash, setMultFlash] = useState(false);
  const [floatLabel, setFloatLabel] = useState(null);
  const [coins, setCoins] = useState([]);
  const [legendGlow, setLegendGlow] = useState(false);
  const [ephemeralRecent, setEphemeralRecent] = useState([]);
  const [statusRewardCopy, setStatusRewardCopy] = useState(() =>
    hasSeenFirstPoints() ? statusRewardReminderCopy() : ""
  );

  const multLabel = formatSavvyMultiplierLabel(multiplier);
  const { band, pct } = useMemo(() => tierProgress(canonicalSavvy), [canonicalSavvy]);

  const refreshWallet = useCallback(() => setWallet(getWalletSnapshot()), []);
  const refreshStatusReward = useCallback(() => {
    setStatusRewardCopy(hasSeenFirstPoints() && remainingStatusRewardActions() > 0 ? statusRewardReminderCopy() : "");
  }, []);

  useEffect(() => {
    refreshStatusReward();
    const refreshSoon = () => {
      refreshStatusReward();
      queueMicrotask(refreshStatusReward);
    };
    window.addEventListener(FTUE_ACTION_EVENT, refreshSoon);
    window.addEventListener(POWER_TOAST_EVENT, refreshSoon);
    return () => {
      window.removeEventListener(FTUE_ACTION_EVENT, refreshSoon);
      window.removeEventListener(POWER_TOAST_EVENT, refreshSoon);
    };
  }, [refreshStatusReward]);

  function setExpandedByUser(next) {
    if (rootRef.current?.contains(document.activeElement)) {
      chevronRef.current?.focus({ preventScroll: true });
    }
    setExpandPreference(next);
    if (!next) setDrawerOpen(false);
    try {
      if (preferenceKey) window.localStorage.setItem(preferenceKey, String(next));
    } catch {
      // Keep the in-memory choice even if storage is blocked.
    }
  }

  function minimize() {
    setExpandedByUser(false);
  }

  function toggleExpanded() {
    setExpandedByUser(!expanded);
    playUiClick();
  }

  function onWalletKeyDown(event) {
    if (expanded && !event.defaultPrevented && event.key === "Escape") {
      event.preventDefault();
      minimize();
    }
  }

  useEffect(() => {
    const onAward = (e) => {
      const d = e.detail || {};
      const mirror = Boolean(d.mirrorOnly);
      const amt = Math.max(1, Math.round(Number(d.amount) || 0));
      const rarity = d.rarity || "NORMAL";
      const origin = d.origin || null;

      playSavvyWalletSound(rarity);
      if (rarity === "LEGENDARY") {
        setLegendGlow(true);
        window.setTimeout(() => setLegendGlow(false), 1400);
      }

      const id = `fly-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      void rootRef.current?.getBoundingClientRect?.();
      setCoins((c) => [...c.slice(-3), { id, amount: amt, rarity, origin }]);

      setPulse(true);
      window.setTimeout(() => setPulse(false), 520);
      setMultFlash(true);
      window.setTimeout(() => setMultFlash(false), 380);

      setFloatLabel({ text: `+${amt} Savvy`, rarity });
      window.setTimeout(() => setFloatLabel(null), 1600);

      if (mirror) {
        setEphemeralRecent((r) =>
          [{ id: `m-${Date.now()}`, type: d.type || "reward", amount: amt, rarity, ts: Date.now() }, ...r].slice(0, 5)
        );
      }
      refreshWallet();
    };
    window.addEventListener(WALLET_AWARD_EVENT, onAward);
    return () => window.removeEventListener(WALLET_AWARD_EVENT, onAward);
  }, [refreshWallet]);

  const removeCoin = useCallback((id) => {
    setCoins((c) => c.filter((x) => x.id !== id));
  }, []);

  const toggleMute = (e) => {
    e?.stopPropagation?.();
    const next = !isSoundMuted();
    setSoundMuted(next);
    setMuted(next);
    if (!next) playUiClick();
  };

  const toggleDrawer = (e) => {
    e?.stopPropagation?.();
    setDrawerOpen((v) => !v);
    playUiClick();
  };

  const mergedRecent = useMemo(() => {
    const a = (ephemeralRecent || []).map((r) => ({
      id: r.id,
      amount: r.amount,
      sign: 1,
      headline: String(r.type || "reward").replace(/_/g, " "),
      rarity: r.rarity,
      ts: r.ts || Date.now(),
      _m: 1,
    }));
    const b = (recentFeed || []).map((r) => ({ ...r, _m: 0 }));
    const seen = new Set();
    const out = [];
    for (const x of [...a, ...b]) {
      const k = x.id || `${x.ts}-${x.amount}`;
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(x);
      if (out.length >= 6) break;
    }
    return out.slice(0, 3);
  }, [ephemeralRecent, recentFeed]);

  const targetRect = rootRef.current?.getBoundingClientRect?.() || null;

  const walletBodyProps = {
    band,
    pct,
    displaySavvy,
    lifetimeEarned,
    multLabel,
    multFlash,
    streak,
    floatLabel,
    reduceMotion,
    mergedRecent,
    drawerOpen,
    toggleDrawer,
    muted,
    toggleMute,
    wallet,
    onMinimize: minimize,
    statusRewardCopy,
  };

  const flyPortal =
    typeof document !== "undefined"
      ? createPortal(
          <AnimatePresence>
            {coins.map((c) => (
              <FlyingCoin
                key={c.id}
                coin={c}
                targetRect={targetRect}
                reduceMotion={Boolean(reduceMotion)}
                onDone={() => removeCoin(c.id)}
              />
            ))}
          </AnimatePresence>,
          document.body
        )
      : null;

  const bubbleClass = [
    "savvy-wallet-bubble",
    pulse ? "is-pulse" : "",
    multFlash ? "is-mult-flash" : "",
    isMobile ? "savvy-wallet-bubble--mobile" : "",
    expanded ? "is-expanded" : "is-collapsed",
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      {legendGlow ? <motion.div className="savvy-wallet-legend-glow" aria-hidden /> : null}
      {flyPortal}
      {isMobile && expanded ? (
        <motion.button
          type="button"
          className="savvy-wallet-mobile-backdrop"
          aria-label="Close Savvy Wallet"
          tabIndex={-1}
          initial={reduceMotion ? false : { opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ duration: 0.2 }}
          onClick={minimize}
        />
      ) : null}

      <div className="savvy-wallet-dock-item" onKeyDown={onWalletKeyDown}>
        <div id="savvy-wallet-root" ref={rootRef} className={bubbleClass}>
        <div className="savvy-wallet-bubble-border" aria-hidden />
        <motion.div
          className="savvy-wallet-bubble-shimmer"
          aria-hidden
          animate={isMobile && expanded ? { opacity: 0.35 } : { opacity: 1 }}
        />

        <WalletView kind="pill" visible={!expanded}>
          <motion.button
            type="button"
            className="savvy-wallet-pill"
            onClick={toggleExpanded}
            aria-expanded={false}
            aria-controls="savvy-wallet-sheet"
            aria-label={`Savvy Wallet: ${formatSavvy(displaySavvy)} points, ${multLabel} multiplier, ${streak} day streak`}
            tabIndex={expanded ? -1 : undefined}
            whileTap={reduceMotion ? undefined : { scale: 0.97 }}
            transition={{ type: "spring", stiffness: 420, damping: 28 }}
          >
            <WalletCoin className="savvy-wallet-pill-orb" />
            <span className="savvy-wallet-pill-main">
              <span className="savvy-wallet-pill-amt">{formatSavvy(displaySavvy)}</span>
              <span className="savvy-wallet-pill-label">Savvy</span>
            </span>
            <span className="savvy-wallet-pill-chips">
              <span className={`savvy-wallet-pill-chip ${multFlash ? "is-hot" : ""}`}>{multLabel}</span>
              <span className="savvy-wallet-pill-chip savvy-wallet-pill-chip--streak" title="Login streak">
                🔥{streak}
              </span>
            </span>
            <AnimatePresence>
              {floatLabel ? (
                <motion.span
                  key={floatLabel.text}
                  className="savvy-wallet-pill-float"
                  initial={{ opacity: 0, y: 4 }}
                  animate={{ opacity: 1, y: -10 }}
                  exit={{ opacity: 0, y: -18 }}
                >
                  {floatLabel.text}
                </motion.span>
              ) : null}
            </AnimatePresence>
          </motion.button>
        </WalletView>

        <WalletView kind="panel" visible={expanded} id="savvy-wallet-sheet">
        {isMobile ? (
          <div className="savvy-wallet-sheet" role="dialog" aria-label="Savvy Wallet">
            <WalletBody {...walletBodyProps} />
          </div>
        ) : (
          <div className="savvy-wallet-desktop">
            <div className="savvy-wallet-hd">
              <motion.div
                className="savvy-wallet-title-row"
                initial={reduceMotion ? false : { opacity: 0, x: -6 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.2 }}
              >
                <WalletCoin className="savvy-wallet-ico" />
                <span className="savvy-wallet-title">Savvy Wallet</span>
              </motion.div>
              <div className="savvy-wallet-badge-tier" title="Rank">
                {band.label}
              </div>
            </div>

            <div className="savvy-wallet-balance">
              <motion.span
                key={displaySavvy}
                initial={reduceMotion ? undefined : { opacity: 0.65, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                className="savvy-wallet-balance-num"
              >
                {formatSavvy(displaySavvy)}
              </motion.span>
              <span className="savvy-wallet-balance-sub">Savvy</span>
            </div>

            <ActiveBoostsBar boosts={activeBoosts} compact className="savvy-wallet-active-boosts" />

            <AnimatePresence>
              {floatLabel ? (
                <motion.div
                  key={floatLabel.text}
                  className={`savvy-wallet-float-lbl savvy-wallet-float-lbl--${floatLabel.rarity}`}
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: -6 }}
                  exit={{ opacity: 0, y: -22 }}
                >
                  {floatLabel.text}
                  {floatLabel.rarity === "LEGENDARY" ? (
                    <span className="savvy-wallet-float-epic"> — LEGENDARY FIND</span>
                  ) : null}
                </motion.div>
              ) : null}
            </AnimatePresence>

            <div className="savvy-wallet-meta">
              <div className="savvy-wallet-meta-row">
                <span className="savvy-wallet-meta-k">Savvy multiplier</span>
                <span className={`savvy-wallet-meta-v ${multFlash ? "is-hot" : ""}`}>{multLabel}</span>
              </div>
              <motion.div
                className="savvy-wallet-meta-row"
                initial={reduceMotion ? false : { opacity: 0 }}
                animate={{ opacity: 1 }}
                transition={{ delay: 0.05 }}
              >
                <span className="savvy-wallet-meta-k">Streak</span>
                <span className="savvy-wallet-meta-v">
                  🔥 {streak} day{streak === 1 ? "" : "s"}
                </span>
              </motion.div>
            </div>

            <div className="savvy-wallet-progress">
              <div className="savvy-wallet-progress-label">
                <span>Next tier</span>
                <span>{pct}%</span>
              </div>
              <div className="savvy-wallet-progress-track">
                <motion.div
                  className="savvy-wallet-progress-fill"
                  initial={false}
                  animate={{ width: `${pct}%` }}
                  transition={{ type: "spring", stiffness: 120, damping: 18 }}
                />
              </div>
            </div>

            <div className="savvy-wallet-mini-feed">
              <div className="savvy-wallet-feed-hd">Recent</div>
              <ul className="savvy-wallet-feed-list">
                {mergedRecent.map((r) => (
                  <li
                    key={r.id}
                    className={`savvy-wallet-feed-item savvy-wallet-feed-item--${String(r.rarity || "NORMAL").toLowerCase()}`}
                  >
                    <span className="savvy-wallet-feed-amt">
                      {(r.sign ?? 1) < 0 ? "-" : "+"}
                      {r.amount}
                    </span>
                    <span className="savvy-wallet-feed-type">
                      {r.headline || String(r.type || "").replace(/_/g, " ")}
                    </span>
                  </li>
                ))}
                {mergedRecent.length === 0 ? (
                  <li className="savvy-wallet-feed-empty">{SCOUT_COPY.wallet.feedEmpty}</li>
                ) : null}
              </ul>
            </div>

            <SavvyCashbackPreview />

            {statusRewardCopy ? (
              <div className="savvy-wallet-status-reward" role="status">
                {statusRewardCopy}
              </div>
            ) : null}

            <motion.div
              className="savvy-wallet-actions"
              initial={reduceMotion ? false : { opacity: 0, y: 4 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.18, delay: 0.06 }}
            >
              <button
                type="button"
                className="savvy-wallet-btn"
                onClick={() => openCamoLocker({ source: "wallet_panel" })}
              >
                Camo Locker
              </button>
              <button
                type="button"
                className="savvy-wallet-btn"
                onClick={() => openContractsHub({ appId: "final10", source: "wallet_panel" })}
              >
                Contracts
              </button>
              <button type="button" className="savvy-wallet-btn" onClick={toggleDrawer} aria-expanded={drawerOpen}>
                {drawerOpen ? "Hide stats" : "Earnings detail"}
              </button>
              <button
                type="button"
                className="savvy-wallet-btn savvy-wallet-btn--ghost"
                onClick={toggleMute}
                aria-pressed={muted}
              >
                {muted ? "Unmute" : "Mute"}
              </button>
            </motion.div>

            {drawerOpen ? (
              <motion.div
                className="savvy-wallet-drawer"
                initial={reduceMotion ? false : { opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                transition={{ duration: 0.22 }}
              >
                <div className="savvy-wallet-stat">
                  <span className="savvy-wallet-stat-k">Biggest win today</span>
                  <span className="savvy-wallet-stat-v">{formatSavvy(wallet.biggestTodayAmount || 0)}</span>
                </div>
                <motion.div
                  className="savvy-wallet-stat"
                  initial={reduceMotion ? false : { opacity: 0, x: -4 }}
                  animate={{ opacity: 1, x: 0 }}
                  transition={{ delay: 0.04 }}
                >
                  <span className="savvy-wallet-stat-k">Lifetime earned</span>
                  <span className="savvy-wallet-stat-v">{formatSavvy(lifetimeEarned || 0)}</span>
                </motion.div>
                <div className="savvy-wallet-stat">
                  <span className="savvy-wallet-stat-k">Total saved (est.)</span>
                  <span className="savvy-wallet-stat-v">${formatSavvy(wallet.totalSavedEstimate || 0)}</span>
                </div>
                <div className="savvy-wallet-stat">
                  <span className="savvy-wallet-stat-k">Projected monthly savings</span>
                  <span className="savvy-wallet-stat-v">${formatSavvy(wallet.projectedMonthlySavings || 0)}</span>
                </div>
                <p className="savvy-wallet-drawer-note">
                  Estimates blend Savvy you earn here with typical deal deltas — not financial advice.
                </p>
              </motion.div>
            ) : null}
          </div>
        )}
        </WalletView>

        <div className="savvy-wallet-particles" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className={`savvy-wallet-particle savvy-wallet-particle--${i}`} />
          ))}
        </div>
        </div>
        <button
          ref={chevronRef}
          type="button"
          className="savvy-wallet-chevron"
          aria-expanded={expanded}
          aria-controls="savvy-wallet-sheet"
          aria-label={expanded ? "Minimize Savvy Wallet" : "Expand Savvy Wallet"}
          onClick={toggleExpanded}
        >
          <span aria-hidden="true">{expanded ? <ChevronDown size={18} /> : <ChevronUp size={18} />}</span>
        </button>
      </div>
    </>
  );
}
