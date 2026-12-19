import { useEffect, useRef } from "react";
import "../styles/MobileTypingMode.css";

const MOBILE_QUERY = "(max-width: 768px), (hover: none) and (pointer: coarse)";
const TEXT_INPUT_TYPES = new Set(["text", "search", "email", "password", "number", "tel", "url"]);
const TYPING = "f10-mobile-typing";
const KEYBOARD = "f10-mobile-keyboard-open";
const RESTORING = "f10-mobile-typing-restoring";
const FIELD_GAP = 12;

function keyboardField(node) {
  if (!node?.matches || node.matches(":disabled, [readonly], [inputmode='none']")) return null;
  if (node.tagName === "INPUT") return TEXT_INPUT_TYPES.has(node.type) ? node : null;
  if (node.tagName === "TEXTAREA") return node;
  if (!node.isContentEditable) return null;
  return node.closest("[contenteditable]") || node;
}

function scrollDelta(field, top, bottom) {
  if (bottom <= top) return 0;
  const rect = field.getBoundingClientRect();
  if (rect.height >= bottom - top - FIELD_GAP * 2 || rect.top < top + FIELD_GAP) {
    return rect.top - top - FIELD_GAP;
  }
  return rect.bottom > bottom - FIELD_GAP ? rect.bottom - bottom + FIELD_GAP : 0;
}

function revealIfClipped(field, top, height) {
  const bottom = top + height;
  // Scroll a dialog's own scroll area before considering the page. A fixed
  // composer can't be brought into view by scrolling the page behind it.
  for (let parent = field.parentElement; parent && parent !== document.body; parent = parent.parentElement) {
    const style = window.getComputedStyle(parent);
    if (/^(auto|scroll|overlay)$/.test(style.overflowY) && parent.scrollHeight > parent.clientHeight) {
      const rect = parent.getBoundingClientRect();
      const innerTop = rect.top + parent.clientTop;
      const delta = scrollDelta(field, Math.max(top, innerTop), Math.min(bottom, innerTop + parent.clientHeight));
      if (Math.abs(delta) > 1) parent.scrollTop += delta;
    }
    if (style.position === "fixed" || parent.matches("dialog[open]")) return;
  }
  const delta = scrollDelta(field, top, bottom);
  if (Math.abs(delta) > 1 && document.scrollingElement) document.scrollingElement.scrollTop += delta;
}

export function installMobileTypingMode() {
  if (!window.matchMedia) return { sync: () => {}, dispose: () => {} };
  const media = window.matchMedia(MOBILE_QUERY);
  const root = document.documentElement;
  const viewport = window.visualViewport;
  const virtualKeyboard = navigator.virtualKeyboard;
  let baseline = 0;
  let lastWidth = 0;
  let field = null;
  let keyboardOpen = false;
  let manuallyDismissed = false;
  let revealTimer;
  let restoreTimer;
  let frame = null;
  const observer = new MutationObserver(() => {
    if (field && !field.isConnected) schedule();
  });

  function setMode(typing, withKeyboard, top = 0, height = 0, inset = 0) {
    const wasTyping = root.classList.contains(TYPING);
    root.classList.toggle(TYPING, typing);
    root.classList.toggle(KEYBOARD, withKeyboard);
    if (withKeyboard) {
      root.style.setProperty("--f10-typing-top", `${top}px`);
      root.style.setProperty("--f10-typing-height", `${height}px`);
      root.style.setProperty("--f10-typing-inset", `${inset}px`);
    } else {
      ["top", "height", "inset"].forEach((name) => root.style.removeProperty(`--f10-typing-${name}`));
    }
    if (typing || wasTyping) {
      window.clearTimeout(restoreTimer);
      root.classList.toggle(RESTORING, !typing && media.matches);
      if (!typing) restoreTimer = window.setTimeout(() => root.classList.remove(RESTORING), 180);
    }
  }

  function sync() {
    window.clearTimeout(revealTimer);
    if (!media.matches) {
      field = null;
      baseline = lastWidth = 0;
      keyboardOpen = manuallyDismissed = false;
      observer.disconnect();
      setMode(false, false);
      return;
    }
    const active = keyboardField(document.activeElement);
    if (active !== field) {
      field = active;
      manuallyDismissed = false;
      observer.disconnect();
      if (field) observer.observe(root, { childList: true, subtree: true });
    }
    const width = root.clientWidth || window.innerWidth;
    const layoutHeight = root.clientHeight || window.innerHeight;
    const viewportHeight = viewport?.height || window.innerHeight;
    const zoomed = Math.abs((viewport?.scale || 1) - 1) > 0.03;

    if (width !== lastWidth) {
      // Discard the portrait baseline after rotation, not during pinch zoom.
      lastWidth = width;
      baseline = 0;
      keyboardOpen = manuallyDismissed = false;
    }
    if (!zoomed) {
      baseline = Math.max(baseline, layoutHeight, viewportHeight);
      const lostHeight = baseline - viewportHeight;
      const keyboardBounds = virtualKeyboard?.boundingRect;
      const overlayKeyboard = keyboardBounds?.height > 0;
      // Payment fields can be in a cross-origin frame, where focus does not
      // bubble. Require the viewport change there too, so videos and browser
      // toolbars alone don't activate typing mode.
      const focusedFrame = document.activeElement?.tagName === "IFRAME";
      const open = Boolean(overlayKeyboard || (
        (field || focusedFrame || keyboardOpen) && lostHeight >= Math.max(100, baseline * 0.16)
      ));
      if (field && keyboardOpen && !open) manuallyDismissed = true;
      if (open) manuallyDismissed = false;
      keyboardOpen = open;
    }

    const typing = Boolean((field && !manuallyDismissed) || keyboardOpen);
    const top = Math.max(0, viewport?.offsetTop || 0);
    const keyboardBounds = virtualKeyboard?.boundingRect;
    const height = Math.min(viewportHeight, keyboardBounds?.height > 0 ? Math.max(0, keyboardBounds.top - top) : viewportHeight);
    const fitKeyboard = typing && keyboardOpen && !zoomed;
    setMode(typing, fitKeyboard, top, height, Math.max(0, layoutHeight - height));
    if (field && typing && !zoomed && height > FIELD_GAP * 2) {
      const target = field;
      // Let the browser pan/scroll to the input first. Avoid responding to
      // ordinary scroll events, which would fight the user's own scrolling.
      revealTimer = window.setTimeout(() => {
        if (target.isConnected && target === keyboardField(document.activeElement)) {
          revealIfClipped(target, Math.max(0, viewport?.offsetTop || 0), height);
        }
      }, 180);
    }
  }

  function schedule() {
    if (frame !== null) return;
    frame = window.requestAnimationFrame(() => {
      frame = null;
      sync();
    });
  }

  const onPointerDown = (event) => {
    // Android Back can dismiss the keyboard without blurring the field.
    // Tapping the same field should hide the widgets again before it opens.
    if (manuallyDismissed && field?.contains(event.target)) {
      manuallyDismissed = false;
      schedule();
    }
  };
  const onViewportPan = () => {
    // Safari can move the visual viewport with no resize. Reposition dialogs,
    // but do not schedule another automatic scroll while the user is panning.
    if (root.classList.contains(KEYBOARD) && Math.abs(viewport.scale - 1) <= 0.03) {
      root.style.setProperty("--f10-typing-top", `${Math.max(0, viewport.offsetTop)}px`);
    }
  };
  document.addEventListener("focusin", schedule, true);
  document.addEventListener("focusout", schedule, true);
  document.addEventListener("pointerdown", onPointerDown, { capture: true, passive: true });
  window.addEventListener("resize", schedule, { passive: true });
  viewport?.addEventListener("resize", schedule);
  viewport?.addEventListener("scroll", onViewportPan, { passive: true });
  virtualKeyboard?.addEventListener("geometrychange", schedule);
  if (media.addEventListener) media.addEventListener("change", schedule);
  else media.addListener(schedule);
  sync();

  return {
    sync: schedule,
    dispose() {
      if (frame !== null) window.cancelAnimationFrame(frame);
      window.clearTimeout(revealTimer);
      window.clearTimeout(restoreTimer);
      observer.disconnect();
      document.removeEventListener("focusin", schedule, true);
      document.removeEventListener("focusout", schedule, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", onViewportPan);
      virtualKeyboard?.removeEventListener("geometrychange", schedule);
      if (media.removeEventListener) media.removeEventListener("change", schedule);
      else media.removeListener(schedule);
      root.classList.remove(TYPING, KEYBOARD, RESTORING);
      setMode(false, false);
    },
  };
}

export function useMobileTypingMode(locationKey) {
  const controller = useRef(null);
  useEffect(() => {
    const installed = installMobileTypingMode();
    controller.current = installed;
    return installed.dispose;
  }, []);
  useEffect(() => {
    controller.current?.sync();
  }, [locationKey]);
}
