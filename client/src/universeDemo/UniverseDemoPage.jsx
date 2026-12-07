import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import SavvyMark from "../components/SavvyMark";
import {
  ACTIVITIES,
  APPS,
  ESTIMATED_MINUTES,
  INDUSTRIES,
  LISTINGS,
  PROBLEMS,
  REWARDS,
  STEPS,
  TRIP_OPTIONS,
  VIDEOS,
} from "./catalog";
import { sendDemoEvent } from "./analyticsClient";
import {
  blockReason,
  completionCount,
  createDemoState,
  demoBalance,
  demoReduce,
  illustrativeValue,
  readDemoState,
  skippedSteps,
  tripLines,
  tripTotal,
  visibleListings,
  writeDemoState,
} from "./engine";
import ProgressionStage from "./ProgressionStage";
import Ps5ValueComparisonStage from "./Ps5ValueComparisonStage";
import { evaluateScout } from "./scout";
import "./universeDemo.css";

function statusLabel(status) {
  if (status === "live-product-simulated-here") return "Live product · simulated station";
  if (status === "simulated-economy") return "Simulated balance";
  if (status === "simulated-marketplace") return "Simulated marketplace";
  return "Preview · not a live service";
}

function formatClock(total) {
  const seconds = Math.max(0, total);
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

function chime() {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return;
  try {
    const ctx = new Ctx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = 660;
    gain.gain.value = 0.03;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.12);
    window.setTimeout(() => ctx.close(), 200);
  } catch {
    /* sound is optional */
  }
}

export default function UniverseDemoPage() {
  const boot = useRef(null);
  if (!boot.current) boot.current = readDemoState();
  const [state, setState] = useState(boot.current.state);
  const [storage] = useState(boot.current.storage);
  const [interacting, setInteracting] = useState(false);
  const [scout, setScout] = useState(null);
  const [videoStep, setVideoStep] = useState(null);
  const [previewId, setPreviewId] = useState(null);
  const [now, setNow] = useState(() => Date.now());
  const scoutMeta = useRef({ lastShownAt: 0, dismissedUntil: 0, answeredHelpAt: 0 });
  const pending = useRef(null);

  function dispatch(action) {
    const at = Date.now();
    setState((prev) => {
      const next = demoReduce(prev, { ...action, at });
      pending.current = [...(pending.current || []), { prev, next, action }];
      return next;
    });
  }

  useEffect(() => {
    writeDemoState(state);
    const changes = pending.current;
    pending.current = null;
    (changes || []).forEach(({ prev, next, action }) => {
      if (action.type === "start" && !prev.started) sendDemoEvent("universe_demo_started", {});
      if (action.type === "start" || action.type === "goto") {
        const viewed = STEPS[next.stepIndex - 1];
        if (viewed) sendDemoEvent("universe_demo_step_viewed", { stepId: viewed.id });
        if (viewed?.id === "rewards") sendDemoEvent("universe_demo_rewards_visit", {});
      }
      if (action.type === "complete") {
        const finished = STEPS[prev.stepIndex - 1];
        if (finished && next.completed[finished.id] && !prev.completed[finished.id]) {
          sendDemoEvent("universe_demo_step_completed", { stepId: finished.id });
          if (next.soundOn) chime();
        }
        if (next.completionAwarded && !prev.completionAwarded) sendDemoEvent("universe_demo_completed", {});
      }
      if (action.type === "video") sendDemoEvent("universe_demo_video_opened", { stepId: action.stepId });
      if (action.type === "help") {
        const current = STEPS[next.stepIndex - 1];
        sendDemoEvent("universe_demo_help_requested", { stepId: current?.id || "welcome" });
      }
      if (action.type === "app" || action.type === "preview") {
        sendDemoEvent("universe_demo_app_interaction", { appId: action.id });
      }
    });
  }, [state]);

  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      const helpAt = state.helpRequests[state.helpRequests.length - 1]?.at || 0;
      const suggestion = evaluateScout({
        now: Date.now(),
        stepIndex: state.stepIndex,
        helpAt,
        answeredHelpAt: scoutMeta.current.answeredHelpAt,
        interacting,
        dismissedUntil: scoutMeta.current.dismissedUntil,
        lastShownAt: scoutMeta.current.lastShownAt,
        completed: state.completed,
        clickCounts: state.clickCounts,
        sectionOpens: state.sectionOpens,
        idleMs: Date.now() - (state.lastInputAt || Date.now()),
        videosOpened: state.videosOpened,
        state,
      });
      if (!suggestion) return;
      if (suggestion.reason === "help") scoutMeta.current.answeredHelpAt = helpAt;
      setScout((current) => {
        if (current?.key === suggestion.key) return current;
        scoutMeta.current.lastShownAt = Date.now();
        return suggestion;
      });
    }, 4000);
    return () => window.clearInterval(id);
  }, [interacting, state]);

  const step = STEPS[state.stepIndex - 1] || null;
  const balance = demoBalance(state);
  const preview = APPS.find((item) => item.id === previewId) || null;
  const reason = step ? blockReason(step.id, state) : "";

  function tryApp(app) {
    dispatch({ type: "app", id: app.id });
    if (app.demo === "final10") dispatch({ type: "goto", stepIndex: STEPS.findIndex((item) => item.id === "final10") + 1 });
    else if (app.demo === "points") dispatch({ type: "goto", stepIndex: STEPS.findIndex((item) => item.id === "points") + 1 });
    else if (app.demo === "trip") dispatch({ type: "goto", stepIndex: STEPS.findIndex((item) => item.id === "trip") + 1 });
    else if (app.demo === "rewards") dispatch({ type: "goto", stepIndex: STEPS.findIndex((item) => item.id === "rewards") + 1 });
    else if (app.demo === "preview") {
      dispatch({ type: "preview", id: app.id });
      setPreviewId(app.id);
    }
  }

  return (
    <div
      className="sud"
      onPointerDown={() => setInteracting(true)}
      onPointerUp={() => setInteracting(false)}
      onPointerCancel={() => setInteracting(false)}
    >
      <a className="sud-kicker" href="#demo-main">Skip to the demo</a>
      <header className="sud-top">
        <div className="sud-brand">
          <SavvyMark variant="brand" size={28} />
          <div>
            <p className="sud-kicker">EyeSpySavvy public demo</p>
            <strong>SavvyScout is your guide</strong>
          </div>
        </div>
        <div className="sud-points" aria-live="polite">
          <span>{balance} demo pts</span>
          <small>${illustrativeValue(balance).toFixed(2)} illustrative</small>
        </div>
        <button type="button" className="btn btn-ghost" aria-pressed={state.soundOn} onClick={() => dispatch({ type: "sound", on: !state.soundOn })}>
          Sound {state.soundOn ? "on" : "off"}
        </button>
      </header>
      {storage === "unavailable" ? <p className="sud-error">This browser is not storing the demo. Progress will reset on refresh. No account data was used.</p> : null}
      <ol className="sud-progress" aria-label="Demo progress">
        {STEPS.map((item, index) => (
          <li key={item.id}>
            <button
              type="button"
              aria-current={state.stepIndex === index + 1 ? "step" : undefined}
              aria-label={`Step ${index + 1}, ${item.title}, ${state.completed[item.id] ? "complete" : "open"}`}
              className={state.completed[item.id] ? "is-done" : ""}
              onClick={() => dispatch({ type: "goto", stepIndex: index + 1 })}
            >
              <span className="sud-step-num">{index + 1}{state.completed[item.id] ? " · Done" : ""}</span>
              <span className="sud-step-name">{item.title}</span>
            </button>
          </li>
        ))}
      </ol>

      <main id="demo-main">
        {state.stepIndex === 0 ? (
          <section className="sud-hero">
            <h1>Welcome to the Savvy Universe.</h1>
            <p className="sud-lead">One connected ecosystem. Countless opportunities. A smarter way to experience everyday life.</p>
            <p>SavvyScout can walk with you. Explore on your own, follow the checklist, watch an optional video, or ask for help. No account is required.</p>
            <div className="sud-meta">
              <span className="chip">{completionCount(state)} of {STEPS.length} stages</span>
              <span className="chip">About {ESTIMATED_MINUTES} minutes</span>
              <span className="chip">Simulated data only</span>
            </div>
            <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: "start" })}>Start the Demo</button>
          </section>
        ) : null}

        {step ? (
          <section className="sud-stage" aria-labelledby="step-title">
            <p className="sud-kicker">Step {state.stepIndex} · checklist {state.completed[step.id] ? "complete" : "open"}</p>
            <h2 id="step-title">{step.headline}</h2>
            <p>{step.summary}</p>
            <p><strong>Checklist:</strong> {step.checklist}</p>
            <div className="sud-actions">
              <button type="button" className="btn btn-ghost" onClick={() => { dispatch({ type: "video", stepId: step.id }); setVideoStep(step.id); }}>Watch the walkthrough</button>
              <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: "help" })}>Ask SavvyScout</button>
            </div>
            <StageBody state={state} dispatch={dispatch} now={now} tryApp={tryApp} />
            {state.blockMessage ? <p className="sud-error" role="status">{state.blockMessage}</p> : null}
            <div className="sud-actions">
              <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: "complete" })}>Mark this step complete</button>
              {state.stepIndex < STEPS.length ? (
                <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: "goto", stepIndex: state.stepIndex + 1 })}>Skip to the next step</button>
              ) : null}
            </div>
            {!state.completed[step.id] && reason ? <p>Still needed: {reason}</p> : null}
            {state.reviews[step.id] ? <Review review={state.reviews[step.id]} /> : null}
          </section>
        ) : null}
      </main>

      {videoStep ? (
        <div className="sud-video-layer" role="dialog" aria-modal="true" aria-label={VIDEOS[videoStep]?.title || "Walkthrough"}>
          <div className="sud-video">
            <h3>{VIDEOS[videoStep]?.title}</h3>
            <p>Optional. {VIDEOS[videoStep]?.durationLabel}. You can keep exploring without it.</p>
            <p>No walkthrough file is attached yet. The placeholder is ready for a later video URL.</p>
            <button type="button" className="btn btn-primary" onClick={() => setVideoStep(null)}>Close</button>
          </div>
        </div>
      ) : null}

      {preview ? (
        <div className="sud-video-layer" role="dialog" aria-modal="true" aria-label={`${preview.name} preview`}>
          <div className="sud-video">
            <p className="sud-status">{statusLabel(preview.status)}</p>
            <h3>{preview.name}</h3>
            <p>{preview.description}</p>
            <p>{preview.problem}</p>
            <p>Connects with {preview.connects.join(", ")}. This preview is not a live service.</p>
            <button type="button" className="btn btn-primary" onClick={() => setPreviewId(null)}>Close preview</button>
          </div>
        </div>
      ) : null}

      {state.completionAwarded && !state.celebrationSeen ? (
        <div className="sud-celebrate" role="dialog" aria-modal="true" aria-label="Demo complete">
          <div className="sud-celebrate-card">
            <div className="sud-confetti" />
            <h2>YOU JUST EXPERIENCED THE SAVVY UNIVERSE!</h2>
            <p>Simulated completion reward: 1,000 demo points. Final demo balance: {balance}.</p>
            <p>Stages complete: {completionCount(state)} of {STEPS.length}.</p>
            <div className="sud-actions">
              <button type="button" className="btn btn-primary" onClick={() => { dispatch({ type: "celebration-seen" }); dispatch({ type: "goto", stepIndex: STEPS.findIndex((item) => item.id === "rewards") + 1 }); }}>Open Savvy Rewards</button>
              <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: "celebration-seen" })}>Keep exploring</button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="sud-assist">
        {scout ? (
          <aside className="sud-scout" aria-live="polite">
            <p className="sud-kicker">SavvyScout</p>
            <p>{scout.message}</p>
            <button type="button" className="btn btn-ghost" onClick={() => { scoutMeta.current.dismissedUntil = Date.now() + 90000; setScout(null); }}>Dismiss</button>
          </aside>
        ) : null}
        <button type="button" className="btn btn-primary sud-help" onClick={() => dispatch({ type: "help" })}>Ask SavvyScout</button>
      </div>
      <footer className="sud-meta">
        <Link to="/support">Contact Savvy</Link>
        <Link to="/register">Join the community</Link>
        <Link to="/privacy">Privacy</Link>
        <button type="button" className="btn btn-ghost" onClick={() => { if (window.confirm("Reset this demo in this browser?")) setState(createDemoState(Date.now())); }}>Reset demo</button>
        {skippedSteps(state).length ? <span>{skippedSteps(state).length} checklist item{skippedSteps(state).length === 1 ? "" : "s"} still open</span> : null}
      </footer>
    </div>
  );
}

function Review({ review }) {
  return (
    <article className="sud-review">
      <h3>SavvyScout after-action review</h3>
      <p>{review.accomplished}</p>
      <p>You selected: {review.selected.length ? review.selected.join(", ") : "nothing recorded for this step."}</p>
      <p>{review.meaning}</p>
      <p>Connects with {review.connects.join(", ") || "this station"}.</p>
      <p>Next: {review.next}</p>
      <p>Demo points from this station: {review.earned.reduce((sum, entry) => sum + entry.amount, 0)}.</p>
      {review.reminders.map((item) => <p key={item}>{item}</p>)}
    </article>
  );
}

function StageBody({ state, dispatch, now, tryApp }) {
  const step = STEPS[state.stepIndex - 1];
  if (!step) return null;
  if (step.id === "disconnected") {
    return (
      <>
        <div className="sud-jump" aria-hidden="true">
          <span>Flights</span><span>Hotel</span><span>Loyalty</span><span>Reviews</span><span>Checkout</span>
        </div>
        <div className="sud-grid">
          {PROBLEMS.map((item) => (
            <button key={item.id} type="button" className="sud-card" aria-pressed={state.problemsSeen.includes(item.id)} onClick={() => dispatch({ type: "problem", id: item.id })}>
              <h3>{item.title}</h3>
              <p>{item.detail}</p>
            </button>
          ))}
        </div>
        <p className="sud-banner">What if these experiences actually worked together?</p>
        <p>We don&apos;t favor brands. We favor evidence. Trust follows the Savvy Evidence Standard. Ads and sponsorships do not secretly set trust scores.</p>
      </>
    );
  }
  if (step.id === "discover") {
    return (
      <div className="sud-map">
        {APPS.map((app, index) => (
          <button
            key={app.id}
            type="button"
            className={`sud-node${state.nodesSeen.includes(app.id) ? " is-on" : ""}`}
            style={{ left: `${18 + (index % 5) * 16}%`, top: `${index < 5 ? 28 : 68}%` }}
            onClick={() => dispatch({ type: "node", id: app.id })}
          >
            {app.name}
          </button>
        ))}
        <p className="sud-banner">Shared demo points, shared progression, and Savvy Core as the connecting layer. No private financials or internal systems are shown.</p>
      </div>
    );
  }
  if (step.id === "apps") {
    return (
      <div className="sud-grid">
        {APPS.map((app) => (
          <article key={app.id} className="sud-panel">
            <div className="sud-mark" aria-hidden="true">{app.mark}</div>
            <p className="sud-status">{statusLabel(app.status)}</p>
            <h3>{app.name}</h3>
            <p>{app.description}</p>
            <p>{app.problem}</p>
            <p>Connects with {app.connects.join(", ")}.</p>
            <button type="button" className="btn btn-primary" onClick={() => tryApp(app)}>Try Demo</button>
          </article>
        ))}
      </div>
    );
  }
  if (step.id === "value-lens") {
    return <Ps5ValueComparisonStage state={state} dispatch={dispatch} />;
  }
  if (step.id === "final10") {
    const elapsed = state.startedAt ? Math.floor((now - state.startedAt) / 1000) : 0;
    return (
      <>
        <p className="sud-banner">Demonstration listings only. Nothing here places a bid.</p>
        <div className="sud-actions">
          <button type="button" className="btn btn-ghost" aria-pressed={state.listingFilter === "all"} onClick={() => dispatch({ type: "filter", filter: "all" })}>All sample listings</button>
          <button type="button" className="btn btn-ghost" aria-pressed={state.listingFilter === "low"} onClick={() => dispatch({ type: "filter", filter: "low" })}>Low competition</button>
        </div>
        <div className="sud-grid">
          {visibleListings(state).map((item) => {
            const left = Math.max(0, item.endsInSec - elapsed);
            return (
              <article key={item.id} className="sud-panel sud-listing">
                <h3>{item.title}</h3>
                <p>Sample bid ${item.bid} · {item.bidders} sample bidders · {item.competition} competition</p>
                <p className="sud-clock">{left === 0 ? "Demo window closed" : `${formatClock(left)} left in this demo`}</p>
                <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: "listing", id: item.id })}>View listing</button>
                <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: "snipe", id: item.id })}>Simulate Quick Snipe</button>
              </article>
            );
          })}
        </div>
        {state.snipeId ? <p>Demo interest recorded for {LISTINGS.find((item) => item.id === state.snipeId)?.title}. No marketplace bid was sent.</p> : null}
        {visibleListings(state).length === 0 ? <p>No demonstration listings match this filter.</p> : null}
      </>
    );
  }
  if (step.id === "points") {
    return (
      <>
        <p>Starting demo balance was 250. The same balance is used in every station. It is not a production wallet.</p>
        <div className="sud-grid">
          {ACTIVITIES.map((item) => (
            <button key={item.id} type="button" className="sud-card" aria-pressed={state.activities.includes(item.id)} onClick={() => dispatch({ type: "activity", id: item.id })}>
              <h3>{item.label}</h3>
              <p>+{item.amount} demo points · {item.apps.join(", ")}</p>
            </button>
          ))}
        </div>
        <h3>Activity history</h3>
        {state.ledger.length === 0 ? <p>No demo earnings yet.</p> : (
          <ul>{state.ledger.map((entry) => <li key={entry.key}>{entry.label}: {entry.amount > 0 ? "+" : ""}{entry.amount}</li>)}</ul>
        )}
      </>
    );
  }
  if (step.id === "progression") return <ProgressionStage state={state} dispatch={dispatch} />;
  if (step.id === "trip") {
    const lines = tripLines(state);
    return (
      <>
        <p className="sud-banner">Trip ID {state.tripId} is reused across these stations. Sample prices, not a booking.</p>
        {Object.entries(TRIP_OPTIONS).map(([group, options]) => (
          <div key={group} className="sud-panel">
            <h3>{group}</h3>
            <div className="sud-grid">
              {options.map((option) => (
                <button key={option.id} type="button" className="sud-card" aria-pressed={state.trip[group] === option.id} onClick={() => dispatch({ type: "trip", group, id: option.id })}>
                  <h3>{option.label}</h3>
                  <p>{option.detail}</p>
                  <p>${option.amount}{option.fee ? ` + $${option.fee} ${option.feeLabel}` : ""}</p>
                </button>
              ))}
            </div>
          </div>
        ))}
        <p>Estimated sample total: ${tripTotal(state)}. {lines.length === 0 ? "Choose a flight and a stay to start the total." : `${lines.length} sample choices included.`}</p>
      </>
    );
  }
  if (step.id === "rewards") {
    return (
      <>
        <p>100 demo points represent $1 only in this demonstration. Real values depend on the program and the partner.</p>
        <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: "rewards-open" })}>Open simulated marketplace</button>
        {state.rewardsOpened ? (
          <div className="sud-grid">
            {REWARDS.map((reward) => (
              <article key={reward.id} className="sud-panel">
                <h3>{reward.name}</h3>
                <p>{reward.points} demo points · about ${illustrativeValue(reward.points).toFixed(2)} illustrative</p>
                <p>{reward.note}</p>
                <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: "reward", id: reward.id })}>Review</button>
                <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: "redeem", id: reward.id })}>Simulate redemption</button>
                {state.redeemed.includes(reward.id) ? <p>Redeemed in this demo. Balance updated. Rank was not reduced.</p> : null}
              </article>
            ))}
          </div>
        ) : <p>The marketplace is closed until you open it.</p>}
      </>
    );
  }
  return (
    <>
      <div className="sud-grid">
        {INDUSTRIES.map((item) => (
          <button key={item.id} type="button" className="sud-card" aria-pressed={state.industriesSeen.includes(item.id)} onClick={() => dispatch({ type: "industry", id: item.id })}>
            <h3>{item.name}</h3>
            <p>{item.example}</p>
          </button>
        ))}
      </div>
      <h2>Stay Savvy. Stay Smart. The best deals from the start.</h2>
      <div className="sud-actions">
        <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: "goto", stepIndex: STEPS.findIndex((item) => item.id === "discover") + 1 })}>Explore the Savvy Universe</button>
        <Link className="btn btn-ghost" to="/register">Join the community</Link>
        <button type="button" className="btn btn-ghost" onClick={() => dispatch({ type: "goto", stepIndex: STEPS.findIndex((item) => item.id === "apps") + 1 })}>Participating applications</button>
        <Link className="btn btn-primary" to="/support">Contact Savvy</Link>
      </div>
      <p>These industries are possibilities, not a list of completed partnerships.</p>
    </>
  );
}
