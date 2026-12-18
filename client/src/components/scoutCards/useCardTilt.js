import { useCallback, useEffect, useRef, useState } from "react";

const MAX_TILT_DEG = 9;

function prefersReducedMotion() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function hasFinePointer() {
  if (typeof window === "undefined" || !window.matchMedia) return false;
  return window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

/**
 * Pointer-driven tilt + foil light position written straight to CSS variables,
 * so moving the pointer never re-renders React.
 */
export function useCardTilt() {
  const ref = useRef(null);
  const frame = useRef(0);
  const enabled = useRef(false);

  useEffect(() => {
    enabled.current = hasFinePointer() && !prefersReducedMotion();
    return () => cancelAnimationFrame(frame.current);
  }, []);

  const onPointerMove = useCallback((e) => {
    const el = ref.current;
    if (!el || !enabled.current) return;
    const rect = el.getBoundingClientRect();
    const px = (e.clientX - rect.left) / rect.width;
    const py = (e.clientY - rect.top) / rect.height;
    cancelAnimationFrame(frame.current);
    frame.current = requestAnimationFrame(() => {
      el.style.setProperty("--tilt-x", `${((0.5 - py) * MAX_TILT_DEG).toFixed(2)}deg`);
      el.style.setProperty("--tilt-y", `${((px - 0.5) * MAX_TILT_DEG).toFixed(2)}deg`);
      el.style.setProperty("--foil-x", `${(px * 100).toFixed(1)}%`);
      el.style.setProperty("--foil-y", `${(py * 100).toFixed(1)}%`);
    });
  }, []);

  const onPointerLeave = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    cancelAnimationFrame(frame.current);
    el.style.setProperty("--tilt-x", "0deg");
    el.style.setProperty("--tilt-y", "0deg");
    el.style.setProperty("--foil-x", "50%");
    el.style.setProperty("--foil-y", "30%");
  }, []);

  return { ref, onPointerMove, onPointerLeave };
}

/** Runs rarity FX loops only while the card is on screen. */
export function useInView(rootMargin = "120px") {
  const ref = useRef(null);
  const [inView, setInView] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    if (typeof IntersectionObserver === "undefined") {
      setInView(true);
      return undefined;
    }
    const io = new IntersectionObserver(([entry]) => setInView(entry.isIntersecting), { rootMargin });
    io.observe(el);
    return () => io.disconnect();
  }, [rootMargin]);
  return [ref, inView];
}