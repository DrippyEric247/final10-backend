const { acceptDemoEvent, demoReport, resetDemoAnalytics } = require("../services/universeDemoAnalytics");

describe("universe demo analytics", () => {
  beforeEach(() => {
    resetDemoAnalytics();
  });

  it("counts only allowlisted events and derives drop-off from those counts", () => {
    expect(acceptDemoEvent("password_reset", {}).ok).toBe(false);
    acceptDemoEvent("universe_demo_started", {});
    acceptDemoEvent("universe_demo_started", {});
    acceptDemoEvent("universe_demo_step_viewed", { stepId: "final10", email: "nope@example.com" });
    acceptDemoEvent("universe_demo_step_viewed", { stepId: "final10" });
    acceptDemoEvent("universe_demo_step_completed", { stepId: "final10" });
    acceptDemoEvent("universe_demo_help_requested", { stepId: "final10" });
    acceptDemoEvent("universe_demo_video_opened", { stepId: "trip" });
    acceptDemoEvent("universe_demo_rewards_visit", {});
    acceptDemoEvent("universe_demo_app_interaction", { appId: "final10" });
    acceptDemoEvent("universe_demo_completed", {});

    const report = demoReport();
    expect(report.started).toBe(2);
    expect(report.completed).toBe(1);
    expect(report.completionRate).toBe(0.5);
    expect(report.helpRequests).toBe(1);
    expect(report.videosOpened).toBe(1);
    expect(report.rewardsVisits).toBe(1);
    const final10 = report.steps.find((step) => step.stepId === "final10");
    expect(final10).toMatchObject({ viewed: 2, completed: 1, dropOff: 1 });
    expect(report.appInteractions).toEqual([{ appId: "final10", count: 1 }]);
    expect(JSON.stringify(report)).not.toMatch(/nope@example.com/);
  });
});
