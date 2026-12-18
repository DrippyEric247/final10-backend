import { partitionFindings } from "@savvy/core/intelligence";

export function runEvidenceValidatorAgent({ signals = [], allowFixtures = true }) {
  const { accepted, rejected } = partitionFindings(signals, { allowFixtures });
  return {
    status: "complete",
    accepted,
    rejected: rejected.map((r) => ({ reason: r.reason, kind: r.finding?.kind })),
  };
}