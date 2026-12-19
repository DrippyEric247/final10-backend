import React from "react";
import SavvyPackOpening from "./SavvyPackOpening";
import ScoutDealCard from "./ScoutDealCard";
import useDealCardFlipTutorialClaim from "../../hooks/useDealCardFlipTutorialClaim";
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
  const claimFlipTutorial = useDealCardFlipTutorialClaim();
  if (!intelligence) return null;
  const key = String(intelligence.listing?.listingId || intelligence.listing?.title || "card");
  return (
    <SavvyPackOpening
      cards={[{ key, intelligence }]}
      label={packLabel}
      opened={initiallyOpened}
      skipAnimation={skipAnimation}
      onOpen={onOpened}
      renderCard={(card, revealDelayMs, tutorialAfterUnwrap) => (
        <ScoutDealCard intelligence={card.intelligence} compact={compact} revealDelayMs={revealDelayMs}
          claimUnwrapTutorial={tutorialAfterUnwrap ? claimFlipTutorial : null} motionOff={skipAnimation} />
      )}
    />
  );
}