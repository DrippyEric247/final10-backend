import React, { useState } from "react";
import { RARITY_TIERS } from "@savvy/core/intelligence";
import ScoutDealCard from "../components/scoutCards/ScoutDealCard";
import SavvyPackOpening from "../components/scoutCards/SavvyPackOpening";
import {
  PS5_CARD_INTELLIGENCE,
  WATCH_CARD_INTELLIGENCE,
  SCOUT_CARD_FIXTURES,
} from "../fixtures/scoutCardIntelligenceFixtures";
import "../components/scoutCards/scoutCards.css";

const PACK_CARDS = SCOUT_CARD_FIXTURES.map((intelligence, i) => ({ key: `fixture-${i}`, intelligence }));

const DESIGN_PREVIEW = RARITY_TIERS.map((tier) => ({
  ...PS5_CARD_INTELLIGENCE,
  syntheticLabel: "Design preview — rarity set manually for visual review.",
  rarity: { tier, score: 0, explanation: ["Design preview only — not a deal assessment."] },
}));

export default function ScoutCardsPrototypePage() {
  const [packRun, setPackRun] = useState(0);

  return (
    <main className="scout-cards-page">
      <span className="scout-cards-badge">Savvy Deal Packs V2 — prototype</span>
      <h1 className="text-2xl font-bold text-violet-50 mb-2">Savvy Scout Deal Cards</h1>
      <p className="text-sm text-violet-200/80 mb-6 max-w-2xl">
        Collectible front/back cards fed by the shared <code>DealIntelligence</code> schema. All examples on this page
        use <strong>synthetic fixtures</strong>. Cursor MCP research does not auto-sync to deployed Final10.
      </p>

      <section aria-labelledby="pack-heading" className="mb-12">
        <div className="flex items-center gap-3 mb-2">
          <h2 id="pack-heading" className="text-lg font-semibold text-violet-100">
            Pack opening (synthetic fixtures)
          </h2>
          <button
            type="button"
            className="text-xs px-3 py-1 rounded border border-violet-500/50 text-violet-100"
            onClick={() => setPackRun((n) => n + 1)}
          >
            Reseal
          </button>
        </div>
        <div className="scout-discovery__packs">
          <SavvyPackOpening
            key={packRun}
            cards={PACK_CARDS}
            label="Savvy Deal Pack"
            renderCard={(card, delay) => <ScoutDealCard intelligence={card.intelligence} compact revealDelayMs={delay} />}
          />
        </div>
      </section>

      <section aria-labelledby="rarity-heading" className="mb-12">
        <h2 id="rarity-heading" className="text-lg font-semibold text-violet-100 mb-1">
          Rarity treatments
        </h2>
        <p className="text-xs text-amber-200/90 mb-4">
          Design preview only: rarity is set manually here to review each visual treatment. Live cards always use the
          DealIntelligence assessment.
        </p>
        <div className="sdp-reveal__grid">
          {DESIGN_PREVIEW.map((intel) => (
            <ScoutDealCard key={intel.rarity.tier} intelligence={intel} compact />
          ))}
        </div>
      </section>

      <section aria-labelledby="static-heading">
        <h2 id="static-heading" className="text-lg font-semibold text-violet-100 mb-2">
          Incomplete total cost (watch fixture)
        </h2>
        <ScoutDealCard intelligence={WATCH_CARD_INTELLIGENCE} />
      </section>
    </main>
  );
}