export const MONTHLY_FREE_CREDIT_USD = 5;
export const OPERATING_CEILING_USD = 4.5;
export const TESTING_RESERVE_USD = 0.5;

export function monthKey(date = new Date()) {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function ceilingForPurpose(purpose) {
  return purpose === "testing" ? MONTHLY_FREE_CREDIT_USD : OPERATING_CEILING_USD;
}

export function createMemoryBudgetStore(initial = {}) {
  const state = {
    month: initial.month || monthKey(),
    spentUsd: Number(initial.spentUsd || 0),
    reservedUsd: Number(initial.reservedUsd || 0),
    testingSpentUsd: Number(initial.testingSpentUsd || 0),
    requests: Number(initial.requests || 0),
  };

  return {
    snapshot() {
      return { ...state, remainingOperatingUsd: Math.max(0, OPERATING_CEILING_USD - state.spentUsd - state.reservedUsd) };
    },
    async reserve({ estimatedUsd = 0, purpose = "operating" } = {}) {
      const currentMonth = monthKey();
      if (state.month !== currentMonth) {
        state.month = currentMonth;
        state.spentUsd = 0;
        state.reservedUsd = 0;
        state.testingSpentUsd = 0;
        state.requests = 0;
      }
      const estimate = Math.max(0, Number(estimatedUsd) || 0);
      const ceiling = ceilingForPurpose(purpose);
      if (state.spentUsd + state.reservedUsd + estimate > ceiling + 1e-12) {
        const err = new Error("AI budget ceiling reached");
        err.code = "AI_BUDGET_EXCEEDED";
        err.status = 402;
        throw err;
      }
      state.reservedUsd += estimate;
      return { reservedUsd: estimate, purpose };
    },
    async settle({ reservedUsd = 0, actualUsd = 0, purpose = "operating" } = {}) {
      state.reservedUsd = Math.max(0, state.reservedUsd - Math.max(0, Number(reservedUsd) || 0));
      const actual = Math.max(0, Number(actualUsd) || 0);
      state.spentUsd += actual;
      state.requests += 1;
      if (purpose === "testing") state.testingSpentUsd += actual;
      return this.snapshot();
    },
    async release({ reservedUsd = 0 } = {}) {
      state.reservedUsd = Math.max(0, state.reservedUsd - Math.max(0, Number(reservedUsd) || 0));
      return this.snapshot();
    },
  };
}
