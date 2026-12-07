import { createDemoState, demoBalance, demoReduce } from "./engine";
import { DEMO_STORAGE_KEY } from "./catalog";
import { nextRankAfter, progressionView, rewardBreakdown, streakSentence } from "./progressionModel";

describe("savvy universe progression demo", () => {
  it("keeps demo points and demo rank in separate buckets", () => {
    let state = createDemoState(1);
    const startXp = state.demoXp;
    state = demoReduce(state, { type: "activity", id: "evidence", at: 2 });
    state = demoReduce(state, { type: "rewards-open", at: 3 });
    state = demoReduce(state, { type: "redeem", id: "badge", at: 4 });
    expect(demoBalance(state)).toBe(250 + 40 - 200);
    expect(state.demoXp).toBe(startXp);
    expect(DEMO_STORAGE_KEY.startsWith("eyespy_public_demo_")).toBe(true);
  });

  it("scales only the illustrative reward and advances rank on the live curve", () => {
    let state = createDemoState(1);
    const before = progressionView(state.demoXp);
    expect(before.rank).toBe("Bronze");
    state = demoReduce(state, { type: "challenge-activity", id: "deal", at: 2 });
    state = demoReduce(state, { type: "challenge-multiplier", multiplier: 2, at: 3 });
    state = demoReduce(state, { type: "challenge-apply", at: 4 });
    const reward = rewardBreakdown(2);
    expect(reward).toMatchObject({ base: 100, bonus: 100, total: 200, illustrative: true });
    expect(demoBalance(state)).toBe(250 + 200);
    const after = progressionView(state.demoXp);
    expect(after.rank).toBe("Silver");
    expect(after.level).toBe(10);
  });

  it("names the next rank separately from the next level and counts recorded activities", () => {
    const silver = progressionView(3020);
    expect(silver.level).toBe(10);
    expect(silver.nextLabel).toBe("Level 11");
    expect(nextRankAfter(silver.level).name).toBe("Gold");
    expect(nextRankAfter(silver.level).minLevel).toBe(20);
    expect(streakSentence(4)).toMatch(/You recorded 4 qualifying activities/);
    expect(streakSentence(4)).toMatch(/3\+/);
    expect(streakSentence(4)).toMatch(/not a count of exactly 3/);
  });

  it("does not treat a rewards browse as qualifying progression", () => {
    const state = demoReduce(createDemoState(1), { type: "journey", id: "browse", at: 2 });
    expect(state.journeyIds).toEqual(["browse"]);
    expect(state.demoXp).toBe(createDemoState(1).demoXp);
  });

  it("does not invent a completed redemption in the progression review", () => {
    let state = demoReduce(createDemoState(1), { type: "goto", stepIndex: 7, at: 1 });
    state = demoReduce(state, { type: "challenge-activity", id: "plan", at: 2 });
    state = demoReduce(state, { type: "challenge-multiplier", multiplier: 1, at: 3 });
    state = demoReduce(state, { type: "challenge-apply", at: 4 });
    state = demoReduce(state, { type: "complete", at: 5 });
    const review = state.reviews.progression;
    expect(review.accomplished).toMatch(/100-point base/);
    expect(review.accomplished).not.toMatch(/redeemed/i);
    expect(review.selected).toContain("Qualifying trip milestone");
    expect(review.reminders.join(" ")).toMatch(/Bronze Level 9 → Silver Level 10/);
    expect(review.reminders.join(" ")).toMatch(/Free 1.0×/);
  });

  it("reports the starting rank even when earlier activities already crossed Silver", () => {
    let state = demoReduce(createDemoState(1), { type: "goto", stepIndex: 7, at: 1 });
    ["deal", "food", "plan", "stay"].forEach((id, index) => {
      state = demoReduce(state, { type: "journey", id, at: 2 + index });
    });
    state = demoReduce(state, { type: "challenge-activity", id: "plan", at: 8 });
    state = demoReduce(state, { type: "challenge-multiplier", multiplier: 2, at: 9 });
    state = demoReduce(state, { type: "challenge-apply", at: 10 });
    state = demoReduce(state, { type: "complete", at: 11 });
    const reminder = state.reviews.progression.reminders.join(" ");
    expect(reminder).toMatch(/Bronze Level 9 → Silver Level 10/);
    expect(reminder).not.toMatch(/Silver Level 10 → Silver Level 10/);
  });
});
