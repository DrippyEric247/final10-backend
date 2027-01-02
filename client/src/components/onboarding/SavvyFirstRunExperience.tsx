import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { POWER_TOAST_EVENT } from "../../lib/final10PowerFeedback";
import { FTUE_ACTION_EVENT } from "../../lib/ftueConfig";
import {
  NOTICE_FADE_MS,
  NOTICE_VISIBLE_MS,
  claimMomentumReminderThisTab,
  claimScanPromptThisTab,
  dismissMomentumReminderThisTab,
  dismissScanPromptThisTab,
  hasCompletedFirstScan,
  hasSeenFirstPoints,
  markFirstPointsSeen,
  recordPostRewardAction,
  remainingStatusRewardActions,
  statusRewardReminderCopy,
} from "../../lib/firstRunNoticeSession";
import { SavvyPointsIcon } from "../rewards/SavvyPointsIcon";
import type { AuthUser } from "../../context/AuthContext";
import "../../styles/SavvyFirstRunExperience.css";

const FIRST_RUN_DONE_KEY = "f10_first_run_savvy_done_v1";
const POST_BOOT_EVENT = "f10:startup-boot-complete";
const BALANCE_NOTICE_SEEN_KEY = "f10_savvy_balance_notice_seen_v1";
const BALANCE_NOTICE_MS = 15000;
const BALANCE_NOTICE_FADE_MS = 240;
let balanceNoticeShownWithoutStorage = false;

function claimBalanceNotice() {
  if (balanceNoticeShownWithoutStorage) return false;
  try {
    if (sessionStorage.getItem(BALANCE_NOTICE_SEEN_KEY) === "1") return false;
    sessionStorage.setItem(BALANCE_NOTICE_SEEN_KEY, "1");
  } catch {
    // Keep the once-per-session guard in memory when browser storage is blocked.
    balanceNoticeShownWithoutStorage = true;
  }
  return true;
}

type Stage = "idle" | "post_boot" | "cards" | "done";
type NoticePhase = "hidden" | "visible" | "fading";

const CARD_CONTENT = [
  {
    id: "deals",
    title: "Final10 finds it — or you hunt it",
    body: "Set Alerts and Savvy Scout watches 24/7. Or jump into Quick Snipes and strike live deals yourself.",
    visual: "🔎",
  },
  {
    id: "earn",
    title: "Stack your Savvy balance",
    body: "Every meaningful action helps build your position.",
    visual: "coin",
  },
  {
    id: "universe",
    title: "Use one balance across apps",
    body: "Final10 is part of the Savvy Universe. More apps. More rewards. Same balance.",
    visual: "🌐",
  },
];

function firstRunStillPending() {
  try {
    return localStorage.getItem(FIRST_RUN_DONE_KEY) !== "1";
  } catch {
    return true;
  }
}

export default function SavvyFirstRunExperience({ user }: { user: AuthUser | null }) {
  const navigate = useNavigate();
  const [stage, setStage] = useState<Stage>("idle");
  const [postBootStep, setPostBootStep] = useState<1 | 2>(1);
  const [cardIdx, setCardIdx] = useState(0);
  const [scanPrompt, setScanPrompt] = useState<NoticePhase>("hidden");
  const [showFirstRewardMessage, setShowFirstRewardMessage] = useState(false);
  const [momentum, setMomentum] = useState<NoticePhase>("hidden");
  const [remainingActions, setRemainingActions] = useState(() => remainingStatusRewardActions());
  const [balanceNotice, setBalanceNotice] = useState<"hidden" | "visible" | "fading">("hidden");
  const [showYoureInMoment, setShowYoureInMoment] = useState(false);
  const firstRewardSeenRef = useRef(hasSeenFirstPoints());
  const noticesRef = useRef<HTMLDivElement>(null);
  const scanPromptStartedRef = useRef(false);
  const momentumStartedRef = useRef(false);

  // Reward and balance updates replace the auth object. Keep the current
  // first-run flow alive after finishing the cards until the account changes.
  const account = user ? user.id ?? user._id ?? true : null;
  const firstRunPending = useMemo(() => Boolean(account) && firstRunStillPending(), [account]);
  const signedIn = Boolean(account);

  useEffect(() => {
    const notices = noticesRef.current;
    if (!signedIn || !notices || typeof ResizeObserver === "undefined") return;
    const rootStyle = document.documentElement.style;
    const sync = () => {
      const height = notices.offsetHeight;
      if (height) {
        rootStyle.setProperty("--f10-first-run-notices-clearance", `calc(var(--f10-first-run-notice-top) + ${height + 8}px)`);
      } else {
        rootStyle.removeProperty("--f10-first-run-notices-clearance");
      }
    };
    const observer = new ResizeObserver(sync);
    observer.observe(notices);
    sync();
    return () => {
      observer.disconnect();
      rootStyle.removeProperty("--f10-first-run-notices-clearance");
    };
  }, [signedIn, scanPrompt, momentum, balanceNotice, showFirstRewardMessage, showYoureInMoment]);

  const showBalanceNotice = useCallback(() => {
    if (claimBalanceNotice()) setBalanceNotice("visible");
  }, []);
  const dismissBalanceNotice = useCallback(() => {
    setBalanceNotice((current) => current === "visible" ? "fading" : current);
  }, []);

  const hideScanPrompt = useCallback((persist: boolean) => {
    if (persist) dismissScanPromptThisTab();
    setScanPrompt((current) => (current === "visible" ? "fading" : current === "fading" ? current : "hidden"));
  }, []);

  const hideMomentum = useCallback((persist: boolean) => {
    if (persist) dismissMomentumReminderThisTab();
    setMomentum((current) => (current === "visible" ? "fading" : current === "fading" ? current : "hidden"));
  }, []);

  const startScanPrompt = useCallback(() => {
    if (scanPromptStartedRef.current) return;
    if (!claimScanPromptThisTab()) return;
    scanPromptStartedRef.current = true;
    setScanPrompt("visible");
  }, []);

  const startMomentumReminder = useCallback(() => {
    if (momentumStartedRef.current) return;
    if (!claimMomentumReminderThisTab()) return;
    momentumStartedRef.current = true;
    setRemainingActions(remainingStatusRewardActions());
    setMomentum("visible");
  }, []);

  useEffect(() => {
    if (!signedIn || balanceNotice === "hidden") return;
    const timer = balanceNotice === "visible"
      ? window.setTimeout(dismissBalanceNotice, BALANCE_NOTICE_MS)
      : window.setTimeout(() => setBalanceNotice("hidden"), BALANCE_NOTICE_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [signedIn, balanceNotice, dismissBalanceNotice]);

  useEffect(() => {
    if (!signedIn || scanPrompt === "hidden") return;
    const timer = scanPrompt === "visible"
      ? window.setTimeout(() => hideScanPrompt(true), NOTICE_VISIBLE_MS)
      : window.setTimeout(() => setScanPrompt("hidden"), NOTICE_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [signedIn, scanPrompt, hideScanPrompt]);

  useEffect(() => {
    if (!signedIn || momentum === "hidden") return;
    const timer = momentum === "visible"
      ? window.setTimeout(() => hideMomentum(true), NOTICE_VISIBLE_MS)
      : window.setTimeout(() => setMomentum("hidden"), NOTICE_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [signedIn, momentum, hideMomentum]);

  useEffect(() => {
    if (!firstRunPending) return;
    const onBoot = () => {
      setStage("post_boot");
      setPostBootStep(1);
      const t1 = window.setTimeout(() => setPostBootStep(2), 760);
      const t2 = window.setTimeout(() => setStage("cards"), 1580);
      return () => {
        window.clearTimeout(t1);
        window.clearTimeout(t2);
      };
    };
    window.addEventListener(POST_BOOT_EVENT, onBoot);
    return () => window.removeEventListener(POST_BOOT_EVENT, onBoot);
  }, [firstRunPending]);

  useEffect(() => {
    if (!signedIn) return;
    if (firstRunPending && stage !== "done") return;
    startScanPrompt();
    startMomentumReminder();
    if (!firstRunPending) return undefined;
    setShowYoureInMoment(true);
    const t = window.setTimeout(() => setShowYoureInMoment(false), 2100);
    return () => window.clearTimeout(t);
  }, [signedIn, firstRunPending, stage, startScanPrompt, startMomentumReminder]);

  useEffect(() => {
    if (!signedIn || scanPrompt !== "visible") return;
    const scannerLink = document.querySelector("a[href='/scanner']");
    if (!scannerLink) return;
    scannerLink.classList.add("savvy-firstrun-highlight");
    return () => scannerLink.classList.remove("savvy-firstrun-highlight");
  }, [signedIn, scanPrompt]);

  useEffect(() => {
    if (!signedIn) return;
    let rewardTimer: number | undefined;
    let reinforcementTimer: number | undefined;
    const onPointsEarned = (evt: Event) => {
      const d = (evt as CustomEvent<{ points?: number }>).detail;
      const pts = Number(d?.points || 0);
      if (!Number.isFinite(pts) || pts <= 0) return;
      if (firstRewardSeenRef.current) return;
      firstRewardSeenRef.current = true;
      markFirstPointsSeen();
      hideScanPrompt(true);
      setShowFirstRewardMessage(true);
      startMomentumReminder();
      rewardTimer = window.setTimeout(() => setShowFirstRewardMessage(false), 3000);
      reinforcementTimer = window.setTimeout(showBalanceNotice, 45000);
    };
    window.addEventListener(POWER_TOAST_EVENT, onPointsEarned);
    return () => {
      window.removeEventListener(POWER_TOAST_EVENT, onPointsEarned);
      if (rewardTimer != null) window.clearTimeout(rewardTimer);
      if (reinforcementTimer != null) window.clearTimeout(reinforcementTimer);
    };
  }, [signedIn, hideScanPrompt, showBalanceNotice, startMomentumReminder]);

  useEffect(() => {
    if (!signedIn) return;
    const onAction = (evt: Event) => {
      const type = String((evt as CustomEvent<{ type?: string }>).detail?.type || "");
      if (type === "scan" || hasCompletedFirstScan()) {
        hideScanPrompt(true);
      }
      if (!firstRewardSeenRef.current && !hasSeenFirstPoints()) return;
      firstRewardSeenRef.current = true;
      const nextCount = recordPostRewardAction();
      const remaining = Math.max(0, 2 - nextCount);
      setRemainingActions(remaining);
      if (remaining <= 0) {
        hideMomentum(true);
        showBalanceNotice();
      }
    };
    window.addEventListener(FTUE_ACTION_EVENT, onAction);
    return () => window.removeEventListener(FTUE_ACTION_EVENT, onAction);
  }, [signedIn, hideScanPrompt, hideMomentum, showBalanceNotice]);

  useEffect(() => {
    if (!signedIn) return;
    const onStorage = () => {
      if (hasCompletedFirstScan()) hideScanPrompt(true);
      setRemainingActions(remainingStatusRewardActions());
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [signedIn, hideScanPrompt]);

  if (!signedIn) return null;

  const finishCards = () => {
    try {
      localStorage.setItem(FIRST_RUN_DONE_KEY, "1");
    } catch {
      /* ignore */
    }
    setStage("done");
  };

  const cardsOpen = firstRunPending && (stage === "post_boot" || stage === "cards");

  return (
    <>
      {firstRunPending && stage === "post_boot" ? (
        <div className="savvy-firstrun-overlay" role="dialog" aria-modal="true">
          <div className="savvy-firstrun-postboot">
            {postBootStep === 1 ? (
              <div className="savvy-firstrun-copy">You build your Savvy balance here...</div>
            ) : (
              <div className="savvy-firstrun-copy">
                <SavvyPointsIcon size={34} glow animated />
                <span>...and use them across the Savvy Universe</span>
                <span className="savvy-firstrun-icons">🛍️ ✈️ 🎮 ✨</span>
              </div>
            )}
          </div>
        </div>
      ) : null}

      {firstRunPending && stage === "cards" ? (
        <div className="savvy-firstrun-overlay" role="dialog" aria-modal="true">
          <div className="savvy-firstrun-card-shell">
            <button className="savvy-firstrun-skip" onClick={finishCards} type="button">
              Skip
            </button>
            <div className="savvy-firstrun-card">
              <div className="savvy-firstrun-visual" aria-hidden>
                {CARD_CONTENT[cardIdx].visual === "coin" ? (
                  <SavvyPointsIcon size={60} glow animated />
                ) : (
                  <span>{CARD_CONTENT[cardIdx].visual}</span>
                )}
              </div>
              <h3>{CARD_CONTENT[cardIdx].title}</h3>
              <p>{CARD_CONTENT[cardIdx].body}</p>
              <div className="savvy-firstrun-dots">
                {CARD_CONTENT.map((c, idx) => (
                  <button
                    key={c.id}
                    className={`savvy-firstrun-dot ${idx === cardIdx ? "is-active" : ""}`}
                    onClick={() => setCardIdx(idx)}
                    type="button"
                    aria-label={`Go to card ${idx + 1}`}
                  />
                ))}
              </div>
              <div className="savvy-firstrun-actions">
                <button
                  type="button"
                  onClick={() => setCardIdx((v) => Math.max(0, v - 1))}
                  className="savvy-firstrun-btn ghost"
                  disabled={cardIdx === 0}
                >
                  Back
                </button>
                {cardIdx < CARD_CONTENT.length - 1 ? (
                  <button type="button" onClick={() => setCardIdx((v) => Math.min(CARD_CONTENT.length - 1, v + 1))} className="savvy-firstrun-btn">
                    Next
                  </button>
                ) : (
                  <button type="button" onClick={finishCards} className="savvy-firstrun-btn">
                    Start your run
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {!cardsOpen ? (
      <div className="savvy-firstrun-notices" ref={noticesRef}>
      {scanPrompt !== "hidden" ? (
        <div
          className={`savvy-firstrun-hint${scanPrompt === "fading" ? " is-fading" : ""}`}
          aria-hidden={scanPrompt === "fading" ? true : undefined}
        >
          <div className="savvy-firstrun-hint-copy">
            <div className="savvy-firstrun-hint-title">Scan your first deal to start your run and build position</div>
            <button
              type="button"
              className="savvy-firstrun-hint-btn"
              onClick={() => navigate("/scanner")}
            >
              Open scanner
            </button>
          </div>
          <button
            type="button"
            className="savvy-firstrun-notice-close"
            aria-label="Dismiss first scan reminder"
            disabled={scanPrompt === "fading"}
            onClick={() => hideScanPrompt(true)}
          >
            ×
          </button>
        </div>
      ) : null}

      {showFirstRewardMessage ? (
        <div className="savvy-firstrun-reward">
          <SavvyPointsIcon size={42} glow animated />
          <div>
            <div className="savvy-firstrun-reward-title">You just stacked your first Savvy balance</div>
            <div className="savvy-firstrun-reward-sub">Savvy points carry across the ecosystem</div>
          </div>
        </div>
      ) : null}

      {momentum !== "hidden" && remainingActions > 0 ? (
        <div
          className={`savvy-firstrun-momentum${momentum === "fading" ? " is-fading" : ""}`}
          role="status"
          aria-hidden={momentum === "fading" ? true : undefined}
        >
          <div>{statusRewardReminderCopy(remainingActions)}</div>
          <button
            type="button"
            className="savvy-firstrun-notice-close"
            aria-label="Dismiss status reward reminder"
            disabled={momentum === "fading"}
            onClick={() => hideMomentum(true)}
          >
            ×
          </button>
        </div>
      ) : null}

      {balanceNotice !== "hidden" ? (
        <div
          className={`savvy-firstrun-reinforce${balanceNotice === "fading" ? " is-fading" : ""}`}
          aria-hidden={balanceNotice === "fading" ? true : undefined}
        >
          <div role="status">
            <div>Your Savvy balance is persistent.</div>
            <div>It carries across future Savvy apps, rewards, and more.</div>
          </div>
          <button type="button" className="savvy-firstrun-reinforce-close"
            aria-label="Dismiss Savvy balance notification"
            disabled={balanceNotice === "fading"} onClick={dismissBalanceNotice}>
            ×
          </button>
        </div>
      ) : null}

      {showYoureInMoment ? (
        <div className="savvy-firstrun-yourein">
          <div className="savvy-firstrun-yourein-title">You&apos;re in.</div>
          <div className="savvy-firstrun-yourein-sub">Every action you take builds your Savvy position across the ecosystem.</div>
        </div>
      ) : null}
      </div>
      ) : null}
    </>
  );
}
