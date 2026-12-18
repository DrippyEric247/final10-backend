import { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { useSavvyMultiplier } from "../hooks/useSavvyMultiplier";
import { UNIVERSAL_BAR_TASK_PULSE_EVENT } from "../lib/universalBoostProgress";
import { POWER_UX } from "../lib/final10PowerConfig";
import { savvyMultiplierBarView, SAVVY_MULTIPLIER_BAR_FLOOR } from "../lib/savvyMultiplierBarView";
import PowerBar from "./PowerBar";
import "../styles/UniversalBoostProgressBar.css";

const ROUTE_VARIANTS = [
  { match: (p) => p.startsWith("/feed"), className: "f10-ubp--violet" },
  { match: (p) => p.startsWith("/auctions"), className: "f10-ubp--green" },
  { match: (p) => p.startsWith("/scanner"), className: "f10-ubp--cyan" },
  { match: (p) => p.startsWith("/profile"), className: "f10-ubp--amber" },
  { match: (p) => p.startsWith("/local-deals"), className: "f10-ubp--emerald" },
  { match: (p) => p.startsWith("/promote"), className: "f10-ubp--rose" },
  { match: (p) => p.startsWith("/promotion"), className: "f10-ubp--rose" },
  { match: (p) => p.startsWith("/promote-listing"), className: "f10-ubp--rose" },
];

export default function UniversalBoostProgressBar() {
  const location = useLocation();
  const { refresh, effectiveMultiplier, coreMultiplierCap } = useSavvyMultiplier({
    refreshEvents: true,
  });
  const refreshRef = useRef(refresh);
  refreshRef.current = refresh;

  const [taskPulse, setTaskPulse] = useState(false);
  const [gainPulse, setGainPulse] = useState(false);
  const [tierUpFlash, setTierUpFlash] = useState(false);
  const [displayMultiplier, setDisplayMultiplier] = useState(1);
  const displayMultiplierRef = useRef(displayMultiplier);
  displayMultiplierRef.current = displayMultiplier;
  const [boostBump, setBoostBump] = useState(false);
  const [gainText, setGainText] = useState("");
  const [levelUpText, setLevelUpText] = useState("");
  const prevMult = useRef(null);
  const tierUpTimer = useRef(null);
  const gainTimer = useRef(null);
  const levelTimer = useRef(null);

  const variant = useMemo(() => {
    const p = location.pathname;
    const found = ROUTE_VARIANTS.find((r) => r.match(p));
    return found?.className || "f10-ubp--neutral";
  }, [location.pathname]);

  useEffect(() => {
    const bump = () => void refreshRef.current();
    window.addEventListener("storage", bump);
    window.addEventListener("f10-universal-progress-refresh", bump);
    window.addEventListener("f10-power-core-updated", bump);
    return () => {
      window.removeEventListener("storage", bump);
      window.removeEventListener("f10-universal-progress-refresh", bump);
      window.removeEventListener("f10-power-core-updated", bump);
    };
  }, []);

  useEffect(() => {
    const onTaskPulse = () => {
      void refreshRef.current();
      setTaskPulse(true);
      window.setTimeout(() => setTaskPulse(false), 520);
    };
    window.addEventListener(UNIVERSAL_BAR_TASK_PULSE_EVENT, onTaskPulse);
    return () =>
      window.removeEventListener(UNIVERSAL_BAR_TASK_PULSE_EVENT, onTaskPulse);
  }, []);

  const bar = useMemo(
    () => savvyMultiplierBarView({ effectiveMultiplier, coreMultiplierCap }),
    [effectiveMultiplier, coreMultiplierCap]
  );

  useEffect(() => {
    if (typeof document === "undefined") return;
    const max = bar.maxNormal > 1 ? bar.maxNormal : 3;
    const intensity = Math.max(0, Math.min(1, (bar.effective - 1) / (max - 1)));
    document.documentElement.style.setProperty("--f10-power-intensity", String(intensity));
  }, [bar.effective, bar.maxNormal]);

  useEffect(() => {
    const m = bar.effective;
    if (prevMult.current != null && m > prevMult.current + 0.0001) {
      setGainPulse(true);
      window.setTimeout(() => setGainPulse(false), 640);
      const diff = m - prevMult.current;
      if (gainTimer.current) window.clearTimeout(gainTimer.current);
      setGainText(`+${diff.toFixed(2)}x`);
      gainTimer.current = window.setTimeout(() => {
        setGainText("");
        gainTimer.current = null;
      }, 1300);
      if (tierUpTimer.current) window.clearTimeout(tierUpTimer.current);
      setTierUpFlash(true);
      if (levelTimer.current) window.clearTimeout(levelTimer.current);
      setLevelUpText(`${bar.multiplierLabel} Savvy`);
      levelTimer.current = window.setTimeout(() => {
        setLevelUpText("");
        levelTimer.current = null;
      }, 1200);
      tierUpTimer.current = window.setTimeout(() => {
        setTierUpFlash(false);
        tierUpTimer.current = null;
      }, 900);
    }
    prevMult.current = m;
  }, [bar.effective, bar.multiplierLabel]);

  useEffect(() => {
    const target = bar.effective;
    const start = Number(displayMultiplierRef.current) || target;
    if (Math.abs(target - start) < 0.001) {
      setDisplayMultiplier(target);
      return undefined;
    }
    const from = start;
    const to = target;
    const startedAt = performance.now();
    let raf = 0;
    const step = (now) => {
      const t = Math.min(1, (now - startedAt) / 340);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplayMultiplier(from + (to - from) * eased);
      if (t < 1) {
        raf = requestAnimationFrame(step);
      } else {
        setBoostBump(true);
        window.setTimeout(() => setBoostBump(false), 440);
      }
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [bar.effective]);

  const animatedBar = useMemo(
    () =>
      savvyMultiplierBarView({
        effectiveMultiplier: displayMultiplier,
        coreMultiplierCap,
      }),
    [displayMultiplier, coreMultiplierCap]
  );

  const progressAria = useMemo(() => {
    const min = SAVVY_MULTIPLIER_BAR_FLOOR;
    const max = animatedBar.maxNormal;
    const now = animatedBar.exceedsNormal
      ? max
      : Math.max(min, Math.min(max, animatedBar.effective));
    const valueText = animatedBar.exceedsNormal
      ? `${animatedBar.multiplierLabel} Savvy earnings multiplier, above the normal ${animatedBar.maxLabel} cap`
      : `${animatedBar.multiplierLabel} Savvy earnings multiplier`;
    return { min, max, now, valueText };
  }, [animatedBar]);

  useEffect(
    () => () => {
      if (tierUpTimer.current) window.clearTimeout(tierUpTimer.current);
      if (gainTimer.current) window.clearTimeout(gainTimer.current);
      if (levelTimer.current) window.clearTimeout(levelTimer.current);
    },
    []
  );

  const tooltip = POWER_UX.BAR_TOOLTIP;

  return (
    <div
      className={`f10-universal-boost-bar ${variant}${
        taskPulse ? " f10-ubp--task-pulse" : ""
      }${gainPulse ? " f10-ubp--gain-pulse" : ""}${
        tierUpFlash ? " f10-ubp--tier-up" : ""
      }`}
      role="region"
      aria-labelledby="f10-power-multiplier-heading"
    >
      {tierUpFlash ? (
        <div className="f10-ubp-tier-burst" aria-hidden />
      ) : null}
      {tierUpFlash ? (
        <div className="f10-ubp-tier-words" aria-live="polite">
          {levelUpText || "MULTIPLIER UP"}
        </div>
      ) : null}
      <div className="f10-ubp-stack">
        <div className="f10-ubp-kicker" id="f10-power-multiplier-heading">
          Power Multiplier
        </div>
        <div className="f10-ubp-inner container" title={tooltip}>
          <PowerBar
            minLabel={animatedBar.minLabel}
            maxLabel={animatedBar.maxLabel}
            fillPercent={animatedBar.fill}
            multiplierLabel={animatedBar.multiplierLabel}
            valueMin={progressAria.min}
            valueMax={progressAria.max}
            valueNow={progressAria.now}
            valueText={progressAria.valueText}
            exceedsCap={animatedBar.exceedsNormal}
            showNearCompleteGlow={animatedBar.fill >= 0.85 && !animatedBar.exceedsNormal}
            gainText={gainText}
            levelUpText={levelUpText}
            className={boostBump ? "f10-powerbar--bump" : ""}
          />
        </div>
        <p className="f10-ubp-hint">{POWER_UX.BAR_HINT_LINE}</p>
      </div>
    </div>
  );
}