import test from "node:test";
import assert from "node:assert/strict";
import { assessDealRarity, evaluateTotalCost, DATA_ORIGINS } from "@savvy/core/intelligence";
import { generateIntelligenceReport } from "../src/orchestrator.js";

test("evaluateTotalCost flags incomplete fees", () => {
  const c = evaluateTotalCost({ price: 11000, shippingCost: null, feesStated: false });
  assert.equal(c.complete, false);
});

test("mythic capped without verified sold", () => {
  const r = assessDealRarity({
    evidenceConfidence: "high",
    hasVerifiedSold: false,
    priceAdvantagePct: 0.3,
    sellerTrustIndex: 0.9,
    identityMatch: 0.95,
  });
  assert.notEqual(r.tier, "mythic");
});

test("PS5 fixture report is synthetic", async () => {
  const report = await generateIntelligenceReport({ fixtureKey: "ps5", stageReport: false });
  assert.equal(report.dataOrigin, DATA_ORIGINS.SYNTHETIC_FIXTURE);
  assert.ok(report.reportMarkdown.includes("Synthetic fixture"));
  assert.ok(report.marketValues.verifiedSoldRange);
});

test("watch fixture surfaces incomplete total cost", async () => {
  const report = await generateIntelligenceReport({ fixtureKey: "watch", stageReport: false });
  assert.equal(report.totalCost.complete, false);
  assert.ok(report.risks.some((x) => /landed cost/i.test(x)));
});