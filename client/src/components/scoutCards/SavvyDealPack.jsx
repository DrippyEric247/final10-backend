import React, { useState } from "react";
import ScoutDealCard from "./ScoutDealCard";
import "./scoutCards.css";

/**
 * Presealed pack — reveals a pre-selected intelligence card (no random economic fabrication).
 */
export default function SavvyDealPack({ intelligence, packLabel = "Savvy Deal Pack" }) {
  const [phase, setPhase] = useState("sealed");
  const [revealed, setRevealed] = useState(false);

  if (!intelligence) return null;

  const openPack = () => {
    if (phase !== "sealed") return;
    setPhase("tearing");
    window.setTimeout(() => {
      setPhase("opened");
      setRevealed(true);
    }, 900);
  };

  return (
    <div className="savvy-deal-pack-wrap">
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
      {revealed ? <ScoutDealCard intelligence={intelligence} /> : null}
    </div>
  );
}