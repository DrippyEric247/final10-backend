import { useEffect } from "react";

// Fixed controls use layout-viewport coordinates. Safari can resize or
// pan only the visual viewport as its browser chrome or keyboard moves.
export function useFloatingVisualViewport() {
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return undefined;
    const root = document.documentElement;
    let frame = 0;
    const sync = () => {
      root.style.setProperty("--f10-viewport-left", `${Math.max(0, viewport.offsetLeft)}px`);
      root.style.setProperty("--f10-viewport-top", `${Math.max(0, viewport.offsetTop)}px`);
      root.style.setProperty("--f10-viewport-right", `${Math.max(0, root.clientWidth - viewport.offsetLeft - viewport.width)}px`);
      root.style.setProperty("--f10-viewport-bottom", `${Math.max(0, root.clientHeight - viewport.offsetTop - viewport.height)}px`);
      root.style.setProperty("--f10-viewport-width", `${viewport.width}px`);
      root.style.setProperty("--f10-viewport-height", `${viewport.height}px`);
    };
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(sync);
    };
    sync();
    viewport.addEventListener("resize", schedule);
    viewport.addEventListener("scroll", schedule);
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      viewport.removeEventListener("resize", schedule);
      viewport.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      ["left", "top", "right", "bottom", "width", "height"].forEach((name) =>
        root.style.removeProperty(`--f10-viewport-${name}`)
      );
    };
  }, []);
}
