import React, { useEffect, useState } from "react";
import ScoutDealCard from "./ScoutDealCard";
import "./scoutCards.css";

/**
 * Presealed pack — reveals a pre-selected intelligence card (no random economic fabrication).
 */
export default function SavvyDealPack({
  intelligence,
  packLabel = "Savvy Deal Pack",
  skipAnimation = false,
  initiallyOpened = false,
  onOpened,
  compact = false,
}) {
  const [phase, setPhase] = useState(initiallyOpened || skipAnimation ? "opened" : "sealed");
  const [revealed, setRevealed] = useState(initiallyOpened || skipAnimation);

  useEffect(() => {
    if (initiallyOpened || skipAnimation) {
      setPhase("opened");
      setRevealed(true);
    }
  }, [initiallyOpened, skipAnimation]);

  if (!intelligence) return null;

  const finishOpen = () => {
    setPhase("opened");
    setRevealed(true);
    if (typeof onOpened === "function") onOpened();
  };

  const openPack = () => {
    if (phase !== "sealed") return;
    if (skipAnimation) {
      finishOpen();
      return;
    }
    setPhase("tearing");
    window.setTimeout(() => finishOpen(), 900);
  };

  return (
    <div className={`savvy-deal-pack-wrap ${compact ? "savvy-deal-pack-wrap--compact" : ""}`}>
      {!revealed ? (
        <button
          type="button"
          className={`savvy-deal-pack ${phase === "tearing" ? "savvy-deal-pack--tear" : ""} ${phase === "opened" ? "savvy-deal-pack--opened" : ""}`}
          onClick={openPack}
          aria-label="Tap to open Savvy Deal Pack"
        >
          <span className="savvy-deal-pack-seal">TAP SEAL</span>
          <span className="savvy-deal-pack-label">{packLabel}</span>
        </button>
      ) : null}
      {revealed ? (
        <ScoutDealCard intelligence={intelligence} liveListing compact={compact} />
      ) : null}
    </div>
  );
}