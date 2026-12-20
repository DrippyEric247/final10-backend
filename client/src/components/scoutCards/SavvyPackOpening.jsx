import React, { useCallback, useEffect, useRef, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { DATA_ORIGINS, RARITY_COLORS, RARITY_ORDER } from "@savvy/core/intelligence";
import coinImage from "../../assets/savvy-points-coin.png";
import { useInView } from "./useCardTilt";
import DealCardWrapper from "./DealCardWrapper";
import "./scoutCards.css";

const TEAR_MS = 520;
const BURST_MS = 380;
export const UNWRAP_MS = 560;
const UNWRAP_ALL_STAGGER_MS = 110;
const UNWRAP_REVEAL_DELAY_MS = 120;
const CARD_STAGGER_S = 0.07;
const MAX_STAGGER_S = 0.5;
const DRAG_TEAR_RATIO = 0.55;

export function packCountLabel(cards) {
  const live = cards.filter((c) => c.intelligence?.dataOrigin === DATA_ORIGINS.LIVE_LISTING_API &&
    !c.intelligence?.listing?.isAlertSnapshot).length;
  const matches = cards.filter((c) => c.intelligence?.listing?.isAlertSnapshot).length;
  const demo = cards.length - live - matches;
  const parts = [];
  if (live) parts.push(`${live} live eBay listing${live === 1 ? "" : "s"}`);
  if (matches) parts.push(`${matches} eBay alert match${matches === 1 ? "" : "es"}`);
  if (demo) parts.push(`${demo} demo card${demo === 1 ? "" : "s"}`);
  return parts.join(" · ") || "Empty pack";
}

export function highestTier(cards) {
  let best = "common";
  (cards || []).forEach((c) => {
    const tier = c?.intelligence?.rarity?.tier;
    if (tier && (RARITY_ORDER[tier] ?? 0) > (RARITY_ORDER[best] ?? 0)) best = tier;
  });
  return best;
}

function fanAngle(index, count) {
  if (count <= 1) return 0;
  const mid = (count - 1) / 2;
  return Math.max(-18, Math.min(18, (index - mid) * 7));
}

/**
 * One foil pack holding a fixed batch of real listing cards.
 * phase: sealed → tearing → bursting → revealed (or straight to revealed when skipped / reduced motion).
 */
export default function SavvyPackOpening({
  cards = [],
  label = "Savvy Deal Pack",
  opened = false,
  openedCards,
  revealImmediately = false,
  skipAnimation = false,
  onOpen,
  renderCard,
  summary,
  wrapCards = true,
  unwrappedCards,
  onUnwrap,
}) {
  const reduceMotion = useReducedMotion();
  const instant = skipAnimation || reduceMotion || revealImmediately;
  const [phase, setPhase] = useState(opened ? "revealed" : "sealed");
  const openedAtMount = useRef(opened);
  const [localUnwrapped, setLocalUnwrapped] = useState(() => new Set());
  const [tearingKeys, setTearingKeys] = useState(() => new Set());
  const [justUnwrapped, setJustUnwrapped] = useState(() => new Set());
  const [pendingKeys, setPendingKeys] = useState(() => new Set());
  const [individuallyUnwrapped, setIndividuallyUnwrapped] = useState(() => new Set());
  const unwrapTimers = useRef([]);
  const [animateIn, setAnimateIn] = useState(false);
  const [dragProgress, setDragProgress] = useState(0);
  const [stageRef, inView] = useInView();
  const sealRef = useRef(null);
  const revealRef = useRef(null);
  const restoreFocus = useRef(false);
  const suppressClick = useRef(false);
  const previouslyOpened = useRef(null);
  const drag = useRef(null);
  const timers = useRef([]);
  const torn = useRef(false);

  useEffect(() => {
    if (opened && phase === "sealed") setPhase("revealed");
  }, [opened, phase]);

  useEffect(() => {
    if (!instant || (phase !== "tearing" && phase !== "bursting")) return;
    timers.current.forEach((t) => window.clearTimeout(t));
    setAnimateIn(false);
    setPhase("revealed");
  }, [instant, phase]);

  useEffect(() => {
    if (phase !== "revealed" || !restoreFocus.current) return;
    restoreFocus.current = false;
    if (document.activeElement === document.body) {
      revealRef.current?.querySelector("button")?.focus({ preventScroll: true });
    }
  }, [phase]);

  useEffect(() => () => {
    timers.current.forEach((t) => window.clearTimeout(t));
    unwrapTimers.current.forEach((t) => window.clearTimeout(t));
  }, []);

  const isUnwrapped = (key) =>
    !wrapCards ||
    skipAnimation ||
    revealImmediately ||
    localUnwrapped.has(key) ||
    (unwrappedCards ? unwrappedCards.has(key) : openedAtMount.current);

  const unwrapState = useRef(null);
  unwrapState.current = { isUnwrapped, onUnwrap, reduceMotion };

  const unwrap = useCallback((keys, { fromKeyboard = false, staggerMs = 0, individual = false } = {}) => {
    const { isUnwrapped: done, onUnwrap: notify, reduceMotion: still } = unwrapState.current;
    const fresh = [...new Set(keys)].filter((k) => !done(k));
    if (!fresh.length) return;
    if (individual) setIndividuallyUnwrapped((prev) => new Set(prev).add(fresh[0]));
    if (notify) notify(fresh);
    const start = (batch) => {
      setLocalUnwrapped((prev) => new Set([...prev, ...batch]));
      setPendingKeys((prev) => {
        if (!batch.some((k) => prev.has(k))) return prev;
        const next = new Set(prev);
        batch.forEach((k) => next.delete(k));
        return next;
      });
      if (still) return;
      setJustUnwrapped((prev) => new Set([...prev, ...batch]));
      setTearingKeys((prev) => new Set([...prev, ...batch]));
      unwrapTimers.current.push(
        window.setTimeout(() => {
          setTearingKeys((prev) => {
            const next = new Set(prev);
            batch.forEach((k) => next.delete(k));
            return next;
          });
        }, UNWRAP_MS)
      );
    };
    if (still || !staggerMs) start(fresh);
    else {
      setPendingKeys((prev) => new Set([...prev, ...fresh.slice(1)]));
      start([fresh[0]]);
      fresh.slice(1).forEach((k, i) => {
        unwrapTimers.current.push(window.setTimeout(() => start([k]), (i + 1) * staggerMs));
      });
    }
    if (fromKeyboard && fresh.length === 1) {
      unwrapTimers.current.push(
        window.setTimeout(() => {
          const cell = [...(revealRef.current?.querySelectorAll("[data-card-key]") || [])].find(
            (el) => el.dataset.cardKey === fresh[0]
          );
          cell?.querySelector(".sdp-unwrap__card button")?.focus({ preventScroll: true });
        }, 0)
      );
    }
  }, []);

  const tear = useCallback((fromKeyboard = false) => {
    if (torn.current || phase !== "sealed") return;
    torn.current = true;
    restoreFocus.current = fromKeyboard;
    previouslyOpened.current = openedCards;
    if (onOpen) onOpen();
    if (instant) {
      setPhase("revealed");
      return;
    }
    setAnimateIn(true);
    setPhase("tearing");
    timers.current.push(
      window.setTimeout(() => setPhase("bursting"), TEAR_MS),
      window.setTimeout(() => setPhase("revealed"), TEAR_MS + BURST_MS)
    );
  }, [phase, instant, onOpen, openedCards]);

  const onSealPointerDown = (e) => {
    if (phase !== "sealed" || e.button !== 0) return;
    suppressClick.current = false;
    drag.current = { x: e.clientX, width: sealRef.current?.getBoundingClientRect().width || 1, moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onSealPointerMove = (e) => {
    if (!drag.current) return;
    const dx = Math.abs(e.clientX - drag.current.x);
    if (dx > 6) drag.current.moved = true;
    const p = Math.min(1, dx / drag.current.width);
    setDragProgress(p);
    if (p >= DRAG_TEAR_RATIO) {
      drag.current = null;
      setDragProgress(0);
      tear();
    }
  };

  const onSealPointerUp = () => {
    suppressClick.current = Boolean(drag.current?.moved);
    drag.current = null;
    setDragProgress(0);
  };

  const tier = highestTier(cards);
  const tierColors = RARITY_COLORS[tier] || RARITY_COLORS.common;
  const count = cards.length;
  const countLabel = packCountLabel(cards);

  if (phase === "revealed") {
    const wrappedKeys = cards.filter((c) => !isUnwrapped(c.key) || pendingKeys.has(c.key)).map((c) => c.key);
    const cellContent = (card, i, entranceDelayMs) => {
      const pending = pendingKeys.has(card.key);
      const open = isUnwrapped(card.key) && !pending;
      const tearingNow = open && tearingKeys.has(card.key);
      const revealDelay = justUnwrapped.has(card.key) ? UNWRAP_REVEAL_DELAY_MS : entranceDelayMs;
      return (
        <div className={`sdp-unwrap ${open ? "is-open" : "is-wrapped"}`}>
          <div
            className="sdp-unwrap__card"
            aria-hidden={open ? undefined : true}
            inert={open ? undefined : ""}
          >
            {open || tearingNow
              ? renderCard(card, open ? revealDelay : 0, open && !tearingNow && individuallyUnwrapped.has(card.key))
              : <div className="sdp-unwrap__placeholder" aria-hidden />}
          </div>
          {!open || tearingNow ? (
            <DealCardWrapper
              index={i}
              total={count}
              tier={card.intelligence?.rarity?.tier}
              tearing={tearingNow}
              onUnwrap={({ fromKeyboard }) => unwrap([card.key], { fromKeyboard, individual: true })}
            />
          ) : null}
        </div>
      );
    };
    return (
      <div ref={revealRef} className={`sdp-reveal sdp-reveal--${tier}`} style={{ "--pack-edge": tierColors.edge, "--pack-glow": tierColors.glow }}>
        {animateIn && !instant ? <span className="sdp-reveal__flash" aria-hidden /> : null}
        {wrappedKeys.length ? (
          <div className="sdp-reveal__actions">
            <span className="sdp-reveal__hint">Tap or swipe each card to unwrap</span>
            {wrappedKeys.length > 1 ? (
              <button
                type="button"
                className="sdp-reveal__unwrap-all"
                onClick={() => unwrap(wrappedKeys, { staggerMs: UNWRAP_ALL_STAGGER_MS })}
              >
                Unwrap all {wrappedKeys.length}
              </button>
            ) : null}
          </div>
        ) : null}
        <div className="sdp-reveal__grid">
          {cards.map((card, i) => {
            const delay = Math.min(MAX_STAGGER_S, i * CARD_STAGGER_S);
            return animateIn && !previouslyOpened.current?.has(card.key) ? (
              <motion.div
                key={card.key}
                data-card-key={card.key}
                className="sdp-reveal__cell"
                initial={{ opacity: 0, y: 90, scale: 0.82, rotate: fanAngle(i, count) }}
                animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
                transition={instant ? { duration: 0 } : { type: "spring", stiffness: 190, damping: 22, delay }}
              >
                {cellContent(card, i, instant ? 0 : Math.round(delay * 1000) + 250)}
              </motion.div>
            ) : (
              <div key={card.key} data-card-key={card.key} className="sdp-reveal__cell">
                {cellContent(card, i, 0)}
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  const tearing = phase === "tearing" || phase === "bursting";

  return (
    <div
      ref={stageRef}
      className={`sdp-pack-stage ${inView && !instant ? "is-in-view" : ""} ${tearing ? "is-tearing" : ""} ${phase === "bursting" ? "is-bursting" : ""}`}
      style={{ "--pack-edge": tierColors.edge, "--pack-glow": tierColors.glow, "--drag": dragProgress }}
    >
      <div className="sdp-pack">
        <motion.button
          ref={sealRef}
          type="button"
          tabIndex={tearing ? -1 : undefined}
          aria-disabled={tearing}
          aria-label={`Tear open ${label} — ${countLabel}`}
          className="sdp-pack__seal"
          onPointerDown={onSealPointerDown}
          onPointerMove={onSealPointerMove}
          onPointerUp={onSealPointerUp}
          onPointerCancel={() => {
            drag.current = null;
            setDragProgress(0);
          }}
          onClick={(e) => {
            if (e.detail === 0 || !suppressClick.current) tear(e.detail === 0);
          }}
          animate={
            tearing
              ? { y: -70, x: 40, rotate: 14, opacity: 0 }
              : { y: 0, x: 0, rotate: dragProgress * 6, opacity: 1 }
          }
          transition={tearing ? { duration: TEAR_MS / 1000, ease: [0.2, 0.7, 0.3, 1] } : { duration: 0.1 }}
        >
          <span className="sdp-pack__seam" aria-hidden />
          <span className="sdp-pack__seal-text">{tearing ? "" : "TEAR TO OPEN"}</span>
        </motion.button>

        <div className="sdp-pack__body">
          <span className="sdp-pack__shine" aria-hidden />
          <span className="sdp-pack__foil" aria-hidden />
          <div className="sdp-pack__emblem">
            <img src={coinImage} alt="" className="sdp-pack__coin" draggable="false" />
          </div>
          <div className="sdp-pack__brand">FINAL10</div>
          <div className="sdp-pack__label">{label}</div>
          <div className="sdp-pack__count">
            {countLabel}
          </div>
          {summary ? <div className="sdp-pack__summary">{summary}</div> : null}
          <span className="sdp-pack__light" aria-hidden />
        </div>
      </div>
      <p className="sdp-pack__help">Tap or swipe across the top seal</p>
    </div>
  );
}