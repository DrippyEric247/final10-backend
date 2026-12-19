import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { AnimatePresence, motion } from "framer-motion";

export const FLIP_CUE_MS = 1400;
const FLIP_TRANSITION_MS = 620;
const BACK_HOLD_MS = 4000;

export function useFlipDemo({ still, flip }) {
  const [phase, setPhase] = useState(null);
  const active = useRef(false);
  const stop = useCallback((restoreFront) => {
    if (!active.current) return;
    active.current = false;
    setPhase(null);
    if (restoreFront) flip(false);
  }, [flip]);
  const start = useCallback(() => {
    active.current = true;
    flip(false);
    setPhase("cue");
  }, [flip]);

  useEffect(() => {
    if (!phase) return undefined;
    const transition = still ? 0 : FLIP_TRANSITION_MS;
    const delay = phase === "cue" ? FLIP_CUE_MS : phase === "back" ? BACK_HOLD_MS + transition : transition;
    const timer = window.setTimeout(() => {
      if (!active.current) return;
      if (phase === "cue") {
        flip(true, !still);
        setPhase("back");
      } else if (phase === "back") {
        flip(false);
        setPhase("return");
      } else {
        active.current = false;
        setPhase(null);
      }
    }, delay);
    return () => window.clearTimeout(timer);
  }, [phase, still, flip]);

  return { phase, start, stop };
}

export default function DealCardFlipTutorial({ coinRef, sceneRef, phase, still, onSkip }) {
  const [box, setBox] = useState(null);
  const cue = phase === "cue";
  useLayoutEffect(() => {
    const coin = coinRef.current;
    const scene = sceneRef.current;
    if (!coin || !scene) return undefined;
    const update = () => {
      const hotspot = coin.getBoundingClientRect();
      const card = scene.getBoundingClientRect();
      const r = cue ? hotspot : card;
      const pad = cue ? 6 : 8;
      setBox({
        top: r.top - pad,
        left: r.left - pad,
        width: r.width + pad * 2,
        height: r.height + pad * 2,
        panelAtTop: hotspot.bottom > window.innerHeight * 0.6,
      });
    };
    update();
    window.addEventListener("scroll", update, true);
    window.addEventListener("resize", update);
    window.visualViewport?.addEventListener("resize", update);
    const observer = typeof ResizeObserver === "function" ? new ResizeObserver(update) : null;
    observer?.observe(scene);
    return () => {
      observer?.disconnect();
      window.removeEventListener("scroll", update, true);
      window.removeEventListener("resize", update);
      window.visualViewport?.removeEventListener("resize", update);
    };
  }, [coinRef, sceneRef, cue]);

  if (!box) return null;
  const { panelAtTop, ...ring } = box;
  return (
    <>
      <div className={`scout-flip-tutorial__spotlight ${cue ? "is-coin" : ""}`} style={ring} aria-hidden="true">
        {cue ? <span className="scout-flip-tutorial__tap">☝</span> : null}
      </div>
      <div className={`scout-flip-tutorial__panel ${panelAtTop ? "is-at-top" : ""}`}>
        <p role="status">{cue
          ? "Tap the Savvy Coin to discover the intelligence behind your deal."
          : "The back shows the pricing, market evidence, and seller details available for this deal."}</p>
        <button type="button" onClick={onSkip}>Skip tutorial</button>
      </div>
    </>
  );
}

export function DealCardFlipTutorialPortal({ phase, ...props }) {
  return createPortal(
    <AnimatePresence>
      {phase ? (
        <motion.div
          className="scout-flip-tutorial"
          initial={{ opacity: props.still ? 1 : 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: props.still ? 0 : 0.24 }}
        >
          <DealCardFlipTutorial phase={phase} {...props} />
        </motion.div>
      ) : null}
    </AnimatePresence>,
    document.body
  );
}
