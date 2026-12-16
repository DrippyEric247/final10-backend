import React, { useState } from "react";
import ScoutDealCard from "../components/scoutCards/ScoutDealCard";
import SavvyDealPack from "../components/scoutCards/SavvyDealPack";
import {
  PS5_CARD_INTELLIGENCE,
  WATCH_CARD_INTELLIGENCE,
  SCOUT_CARD_FIXTURES,
} from "../fixtures/scoutCardIntelligenceFixtures";
import "../components/scoutCards/scoutCards.css";

export default function ScoutCardsPrototypePage() {
  const [browseIndex, setBrowseIndex] = useState(0);
  const browse = SCOUT_CARD_FIXTURES[browseIndex];

  return (
    <main className="scout-cards-page">
      <span className="scout-cards-badge">Scout Cards V1 — local prototype</span>
      <h1 className="text-2xl font-bold text-violet-50 mb-2">Savvy Scout Deal Cards</h1>
      <p className="text-sm text-violet-200/80 mb-6 max-w-lg">
        Collectible front/back cards fed by the shared <code>DealIntelligence</code> schema. All examples
        on this page use <strong>synthetic fixtures</strong>. Cursor MCP research does not auto-sync to
        deployed Final10.
      </p>

      <section aria-labelledby="pack-heading" className="mb-10">
        <h2 id="pack-heading" className="text-lg font-semibold text-violet-100 mb-2">
          Pack opening (PS5 fixture)
        </h2>
        <SavvyDealPack intelligence={PS5_CARD_INTELLIGENCE} />
      </section>

      <section aria-labelledby="browse-heading" className="mb-10">
        <h2 id="browse-heading" className="text-lg font-semibold text-violet-100 mb-2">
          Browse without packs
        </h2>
        <div className="flex gap-2 mb-4">
          <button
            type="button"
            className="text-xs px-3 py-1 rounded border border-violet-500/50 text-violet-100"
            onClick={() => setBrowseIndex(0)}
          >
            PS5
          </button>
          <button
            type="button"
            className="text-xs px-3 py-1 rounded border border-violet-500/50 text-violet-100"
            onClick={() => setBrowseIndex(1)}
          >
            Watch
          </button>
        </div>
        <ScoutDealCard intelligence={browse} />
      </section>

      <section aria-labelledby="static-heading">
        <h2 id="static-heading" className="text-lg font-semibold text-violet-100 mb-2">
          Static card (watch — incomplete cost)
        </h2>
        <ScoutDealCard intelligence={WATCH_CARD_INTELLIGENCE} />
      </section>
    </main>
  );
}