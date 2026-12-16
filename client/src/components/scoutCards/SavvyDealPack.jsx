import React from "react";
import SavvyPackOpening from "./SavvyPackOpening";
import ScoutDealCard from "./ScoutDealCard";
import "./scoutCards.css";

/**
 * Single-listing presealed pack. Reveals the pre-selected intelligence card — no random economics.
 */
export default function SavvyDealPack({
  intelligence,
  packLabel = "Savvy Deal Pack",
  skipAnimation = false,
  initiallyOpened = false,
  onOpened,
  compact = false,
}) {
  if (!intelligence) return null;
  const key = String(intelligence.listing?.listingId || intelligence.listing?.title || "card");
  return (
    <SavvyPackOpening
      cards={[{ key, intelligence }]}
      label={packLabel}
      opened={initiallyOpened}
      skipAnimation={skipAnimation}
      onOpen={onOpened}
      renderCard={(card, revealDelayMs) => (
        <ScoutDealCard intelligence={card.intelligence} compact={compact} revealDelayMs={revealDelayMs} />
      )}
    />
  );
}