import { useEffect, useRef, useState } from "react";
import {
  ACCOUNT_RANKS,
  CHALLENGE_ACTIVITIES,
  ILLUSTRATIVE_MULTIPLIERS,
  JOURNEY,
  LIVE_EARNINGS,
  MEMBERSHIP_EARNING,
  SAMPLE_CHALLENGES,
  comparisonOutcomes,
  DEMO_XP_START,
  nextRankAfter,
  progressionView,
  qualifyingJourneyXp,
  rankTransition,
  rewardBreakdown,
  streakSentence,
} from "./progressionModel";

const QUALIFYING_EXAMPLES = [
  "Discovering and engaging with eligible deals.",
  "Completing qualifying purchases.",
  "Using connected Savvy applications when the activity itself qualifies.",
  "Completing trip-planning milestones.",
  "Participating in eligible challenges.",
  "Maintaining a qualifying activity streak.",
  "Completing app-specific milestones.",
];

export default function ProgressionStage({ state, dispatch }) {
  const view = progressionView(state.demoXp);
  const reward = rewardBreakdown(state.challengeMultiplier);
  const qualifyingCount = JOURNEY.filter((item) => item.qualifies && state.journeyIds.includes(item.id)).length;
  const startView = progressionView(DEMO_XP_START);
  const unlocked = view.rank !== startView.rank;
  const outcomes = state.challengeApplied ? comparisonOutcomes(state.demoXp) : [];
  const nextRank = nextRankAfter(view.level);
  const [rankAnnouncement, setRankAnnouncement] = useState("");
  const [motionOk, setMotionOk] = useState(true);
  const previousXp = useRef(state.demoXp);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => setMotionOk(!media.matches);
    apply();
    media.addEventListener?.("change", apply);
    return () => media.removeEventListener?.("change", apply);
  }, []);

  useEffect(() => {
    const previous = previousXp.current;
    if (previous === state.demoXp) return;
    const shift = rankTransition(previous, state.demoXp);
    previousXp.current = state.demoXp;
    if (!shift.changed || shift.from.rank === shift.to.rank) return;
    setRankAnnouncement(`${shift.from.rank} Level ${shift.from.level} → ${shift.to.rank} Level ${shift.to.level}`);
  }, [state.demoXp]);

  return (
    <div className="sud-stack">
      <p className="sud-banner">
        Simulated progression for this browser. It uses the live level curve and rank names, and it does not change a Final10 account.
      </p>
      <p>
        Qualifying activity in participating applications can add to one shared progression track. Savvy Points are spent and earned separately.
        A redemption does not lower this demo rank.
      </p>
      <ul>
        {QUALIFYING_EXAMPLES.map((item) => <li key={item}>{item}</li>)}
      </ul>
      <p>Not every click, visit, or transaction qualifies. Each station below states its own rule.</p>

      <div className="sud-split">
        <section className="sud-panel" aria-label="Demo rank">
          <p className="sud-status">Current demo rank</p>
          <h3 className={rankAnnouncement && motionOk ? "sud-rank-title is-rising" : "sud-rank-title"}>{view.headline}</h3>
          {rankAnnouncement ? (
            <p className={motionOk ? "sud-rankup is-motion" : "sud-rankup"} role="status">
              Rank up: {rankAnnouncement}
            </p>
          ) : null}
          <p>Next account level: {view.nextLabel}. {view.xpToNext} XP to go on the live curve.</p>
          <p>
            Next named rank: {nextRank ? `${nextRank.name} at level ${nextRank.minLevel}` : `${view.rank} is the highest named rank in this cycle`}.
          </p>
          <div className="sud-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={view.xpPercent} aria-label="Progress toward the next level">
            <span style={{ width: `${view.xpPercent}%` }} />
          </div>
          <p>Demo XP {view.xp}. This profile starts just below Silver so a short session can cross a real rank boundary.</p>
          <p>Ranks in the product: {ACCOUNT_RANKS.map((rank) => `${rank.name} at level ${rank.minLevel}`).join(", ")}. They are display titles, not a second currency.</p>
        </section>
        <section className="sud-panel">
          <h3>Recently unlocked in this demo</h3>
          {unlocked ? (
            <p>Illustrative demo benefit: the {view.rank} rank title on this demo profile. Membership features were not unlocked.</p>
          ) : (
            <p>No new rank title yet. Apply the challenge to add 100 demo XP.</p>
          )}
          <h3>Challenges you can read about</h3>
          <ul>
            {SAMPLE_CHALLENGES.map((item) => (
              <li key={item.id}><strong>{item.title}.</strong> {item.detail} This demo does not complete it.</li>
            ))}
          </ul>
          <p>Next account level after {view.rank} Level {view.level} is {view.nextLabel}. Next named rank is {nextRank ? `${nextRank.name} at level ${nextRank.minLevel}` : "already the highest named rank"}.</p>
        </section>
      </div>

      <section className="sud-panel">
        <h3>How an eligible reward can scale</h3>
        <p>The table is an illustration of one eligible 100-point base. It is not the live membership rate, and it is not applied to every purchase.</p>
        <table className="sud-table">
          <thead>
            <tr><th>Illustrative multiplier</th><th>Example reward</th></tr>
          </thead>
          <tbody>
            {ILLUSTRATIVE_MULTIPLIERS.map((value) => (
              <tr key={value}>
                <td>{value}×</td>
                <td>{Math.round(100 * value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="sud-actions" role="group" aria-label="Illustrative multiplier">
          {ILLUSTRATIVE_MULTIPLIERS.map((value) => (
            <button
              key={value}
              type="button"
              className="btn btn-ghost"
              aria-pressed={state.challengeMultiplier === value}
              onClick={() => dispatch({ type: "challenge-multiplier", multiplier: value })}
            >
              {value}×
            </button>
          ))}
        </div>
        <p aria-live="polite">
          Base Savvy Points: {reward.base}. Bonus Savvy Points: {reward.bonus}. Illustrative total: {reward.total}.
        </p>
        <h3>Live earnings rules, not applied by this slider</h3>
        <ul>
          <li>Membership rates at a {LIVE_EARNINGS.powerFloor}× power floor: {MEMBERSHIP_EARNING.map((item) => `${item.label} ${item.multiplier}×`).join(", ")}. Premium adds +0.15 and Pro adds +0.35 on top of that floor. They are not a second copy of the illustrative slider.</li>
          <li>A yearly plan adds +{LIVE_EARNINGS.yearlyAdditive}. Connected apps add +{LIVE_EARNINGS.ecosystemByApps[1]}, +{LIVE_EARNINGS.ecosystemByApps[2]}, or +{LIVE_EARNINGS.ecosystemByApps[3]} for one, two, or three connected apps.</li>
          <li>Deal Streak adds +0.05 at 3, +0.10 at 5, or +0.15 at 10 qualifying deals. The highest marker replaces the lower ones.</li>
          <li>Those ordinary pieces are capped at {LIVE_EARNINGS.coreCap}× before a temporary event.</li>
          <li>Double Points starts at {LIVE_EARNINGS.doubleBase}× and Triple Points at {LIVE_EARNINGS.tripleBase}×. Premium becomes {LIVE_EARNINGS.premiumEvent.double}× / {LIVE_EARNINGS.premiumEvent.triple}×. Pro becomes {LIVE_EARNINGS.proEvent.double}× / {LIVE_EARNINGS.proEvent.triple}×. Mythic is {LIVE_EARNINGS.mythicMultiplier}× for {LIVE_EARNINGS.mythicHours} hours. Events are not always on, and they do not apply to every purchase.</li>
        </ul>
      </section>

      <section className="sud-panel">
        <h3>One person, several applications</h3>
        <p>Eligible activity can count toward the same Savvy Core progression. You do not restart the demo rank in every app. App rules still apply.</p>
        <div className="sud-grid">
          {JOURNEY.map((item) => (
            <button
              key={item.id}
              type="button"
              className="sud-card"
              aria-pressed={state.journeyIds.includes(item.id)}
              onClick={() => dispatch({ type: "journey", id: item.id })}
            >
              <p className="sud-status">{item.app}</p>
              <h3>{item.label}</h3>
              <p>{item.rule}</p>
              <p>{item.qualifies ? `+${item.xp} demo XP` : "No progression XP"}</p>
            </button>
          ))}
        </div>
        <p>Qualifying demo XP from these stations: {qualifyingJourneyXp(state.journeyIds)}.</p>
      </section>

      <section className="sud-panel">
        <h3>Consistency</h3>
        <p>One activity gets you started. Consistency moves you forward. Your progression opens new opportunities.</p>
        <ol>
          <li>Qualifying activities selected here: {qualifyingCount}.</li>
          <li>{streakSentence(qualifyingCount)}</li>
          <li>Milestones and rank use the same demo XP total. Points are not the meter.</li>
          <li>Multipliers apply only when an activity is eligible, and they can expire or cap.</li>
        </ol>
        <p>Nothing here promises a financial return or unlimited points.</p>
      </section>

      <section className="sud-panel" aria-label="Status challenge">
        <h3>Status challenge</h3>
        <p>Choose a qualifying activity, set the illustrative multiplier, then apply it to this demo only.</p>
        <div className="sud-actions">
          {CHALLENGE_ACTIVITIES.map((item) => (
            <button
              key={item.id}
              type="button"
              className="btn btn-ghost"
              aria-pressed={state.challengeActivity === item.id}
              onClick={() => dispatch({ type: "challenge-activity", id: item.id })}
            >
              {item.app}: {item.label}
            </button>
          ))}
        </div>
        <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: "challenge-apply" })}>
          Apply illustrative reward
        </button>
        {state.challengeApplied ? (
          <div>
            <p>Demo reward updated to {reward.total} points. Progression advanced by 100 XP, not by the multiplier.</p>
            {unlocked ? <p>Illustrative tier benefit unlocked: {view.rank} rank title on this demo profile.</p> : null}
            <table className="sud-table">
              <thead>
                <tr><th>Outcome</th><th>Rank</th><th>Level</th><th>XP to next</th></tr>
              </thead>
              <tbody>
                {outcomes.map((item) => (
                  <tr key={item.id}>
                    <td>{item.label}{item.kind === "comparison" ? " (not your completed history)" : ""}</td>
                    <td>{item.rank}</td>
                    <td>{item.level}</td>
                    <td>{item.xpToNext}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : null}
      </section>

      <section className="sud-panel">
        <h3>Points and progression</h3>
        <p>Savvy Points are the reward currency. Progression is advancement through the ecosystem. Eligible activity can do both. Spending points in this demo does not reduce demo XP.</p>
        <h2>YOU&apos;RE NOT JUST COLLECTING POINTS. YOU&apos;RE BUILDING YOUR SAVVY STATUS.</h2>
        <p>Explore more. Participate more. Unlock more. Your Savvy journey grows with you.</p>
      </section>
    </div>
  );
}
