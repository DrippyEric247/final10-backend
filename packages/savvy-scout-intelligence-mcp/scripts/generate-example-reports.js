import { generateIntelligenceReport } from "../src/orchestrator.js";

async function main() {
  const ps5 = await generateIntelligenceReport({ fixtureKey: "ps5" });
  const watch = await generateIntelligenceReport({ fixtureKey: "watch" });
  console.log("PS5 rarity:", ps5.rarity?.tier, ps5.staging?.markdownPath);
  console.log("Watch rarity:", watch.rarity?.tier, watch.staging?.markdownPath);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});