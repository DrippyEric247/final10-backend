import React, { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useReducedMotion } from "framer-motion";
import { RARITY_COLORS, DATA_ORIGINS } from "@savvy/core/intelligence";
import coinImage from "../../assets/savvy-points-coin.png";
import { useCardTilt, useInView } from "./useCardTilt";
import { AUTHENTICITY_CHECK_EXPLANATION } from "../../lib/authenticityGuaranteeCard";
import {
  EbayMoneyBackGuaranteeBackSection,
  EbayMoneyBackGuaranteeChip,
} from "../ebay/EbayMoneyBackGuarantee";
import { dealCardFrontFacts } from "../../lib/dealCardFrontFacts";
import { DEAL_CARD_TUTORIAL_STARTED, PLAY_DEAL_CARD_TUTORIAL } from "../../lib/dealCardFlipTutorial";
import { dealCardImageUrl } from "../../lib/dealCardImageUrl";
import { listingFormatBadge } from "../../lib/dealSearchMode";
import { DealCardFlipTutorialPortal, useFlipDemo } from "./DealCardFlipTutorial";
import SavvyCashbackPreview from "../wallet/SavvyCashbackPreview";
import StockXMarketIntelligenceSection from "./StockXMarketIntelligenceSection";
import "./scoutCards.css";

const PARTICLE_COUNT = { common: 0, rare: 4, epic: 5, legendary: 6, mythic: 6 };

export function formatListingPrice(n, currency = "USD") {
  if (n == null || !Number.isFinite(Number(n))) return "—";
  try {
    return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(Number(n));
  } catch {
    return `$${Number(n)}`;
  }
}

const money = formatListingPrice;

function fmtTime(seconds) {
  const s = Math.max(0, Math.floor(Number(seconds) || 0));
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m ${String(sec).padStart(2, "0")}s`;
}

function fmtObserved(iso) {
  if (!iso) return "unknown";
  const t = new Date(iso);
  if (Number.isNaN(t.getTime())) return "unknown";
  return t.toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

function stop(e) {
  e.stopPropagation();
}

function DealCardFacts({ intelligence }) {
  const facts = dealCardFrontFacts(intelligence);
  return (
    <div
      className="scout-card-facts"
      onWheel={stop}
      onTouchMove={stop}
      tabIndex={0}
      role="region"
      aria-label="Listing details"
    >
      <h2 className="scout-card-title">{facts.title}</h2>
      <dl>
        <div><dt>Brand</dt><dd>{facts.brand}{facts.provenance?.brand ? <span className="scout-card-source"> · {facts.provenance.brand.replace(/_/g, " ")}</span> : null}</dd></div>
        <div><dt>Model</dt><dd>{facts.model}{facts.provenance?.model ? <span className="scout-card-source"> · {facts.provenance.model.replace(/_/g, " ")}</span> : null}</dd></div>
        {facts.specs.map((row) => (
          <div key={row.label}><dt>{row.label}</dt><dd>{row.value}{facts.provenance?.size && row.label.toLowerCase().includes("size") ? <span className="scout-card-source"> · {String(facts.provenance.size).replace(/_/g, " ")}</span> : null}</dd></div>
        ))}
        <div><dt>Condition</dt><dd>{facts.condition}</dd></div>
        <div><dt>Description</dt><dd>{facts.description}{facts.provenance?.description ? <span className="scout-card-source"> · listing</span> : null}</dd></div>
        <div><dt>Shipping</dt><dd>{facts.shipping}</dd></div>
      </dl>
    </div>
  );
}

function ClaimTag({ kind }) {
  const labels = {
    listed: "Listed",
    verified: "Verified",
    estimate: "Estimate",
    synthetic: "Demo data",
    unverified: "Not verified",
    insufficient: "Insufficient evidence",
  };
  return <span className={`scout-claim scout-claim--${kind}`}>{labels[kind]}</span>;
}

function ScoutDealCard({
  intelligence,
  className = "",
  liveListing = false,
  compact = false,
  liveSeconds,
  onSave,
  saved = false,
  saving = false,
  motionOff = false,
  revealDelayMs = 0,
  claimUnwrapTutorial = null,
  manualTutorial = false,
}) {
  const [flipped, setFlipped] = useState(false);
  const [coinSpin, setCoinSpin] = useState(0);
  const [showWhy, setShowWhy] = useState(false);
  const [failedImage, setFailedImage] = useState(null);
  const frontButton = useRef(null);
  const backButton = useRef(null);
  const moveFocus = useRef(false);
  const tilt = useCardTilt();
  const [sceneRef, inView] = useInView();
  const still = Boolean(useReducedMotion() || motionOff);
  const [auctionTick, setAuctionTick] = useState(0);
  const listingClock = intelligence?.listing || {};
  useEffect(() => {
    if (!inView || !listingClock.isAuction) return undefined;
    const id = window.setInterval(() => setAuctionTick((n) => n + 1), 1000);
    return () => window.clearInterval(id);
  }, [inView, listingClock.isAuction]);
  const manuallyExplored = useRef(false);
  const liveTutorialTarget = Boolean(intelligence && intelligence.dataOrigin !== DATA_ORIGINS.SYNTHETIC_FIXTURE &&
    (liveListing || intelligence.dataOrigin === DATA_ORIGINS.LIVE_LISTING_API));
  const demoFlip = useCallback((showBack, spin) => {
    setFlipped(showBack);
    if (spin) setCoinSpin((n) => n + 1);
  }, []);
  const { phase: demoPhase, start: beginDemo, stop: stopDemo } = useFlipDemo({ still, flip: demoFlip });
  const startDemo = useCallback(() => {
    const coin = frontButton.current;
    const scene = sceneRef.current;
    if (!coin || !scene) return;
    const bounds = coin.getBoundingClientRect();
    if (bounds.top < 12 || bounds.bottom > window.innerHeight - 24) {
      scene.scrollIntoView?.({ block: "center", behavior: "instant" });
    }
    window.dispatchEvent(new CustomEvent(DEAL_CARD_TUTORIAL_STARTED, { detail: scene }));
    beginDemo();
  }, [beginDemo, sceneRef]);

  useEffect(() => {
    if (!claimUnwrapTutorial || !liveTutorialTarget) return undefined;
    let active = true;
    void claimUnwrapTutorial().then((play) => {
      if (play && active && !manuallyExplored.current) startDemo();
    });
    return () => { active = false; };
  }, [claimUnwrapTutorial, liveTutorialTarget, startDemo]);

  useEffect(() => {
    const scene = sceneRef.current;
    if (!scene || !liveTutorialTarget) return undefined;
    const replay = () => {
      manuallyExplored.current = true;
      startDemo();
    };
    scene.addEventListener(PLAY_DEAL_CARD_TUTORIAL, replay);
    return () => scene.removeEventListener(PLAY_DEAL_CARD_TUTORIAL, replay);
  }, [liveTutorialTarget, sceneRef, startDemo]);

  useEffect(() => {
    if (manualTutorial) startDemo();
  }, [manualTutorial, startDemo]);

  const skipDemo = useCallback(() => {
    stopDemo(true);
    frontButton.current?.focus({ preventScroll: true });
  }, [stopDemo]);

  useEffect(() => {
    if (!demoPhase) return undefined;
    const onKey = (event) => {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      event.preventDefault();
      skipDemo();
    };
    const onAnotherTutorial = (event) => {
      if (event.detail !== sceneRef.current) stopDemo(true);
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener(DEAL_CARD_TUTORIAL_STARTED, onAnotherTutorial);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener(DEAL_CARD_TUTORIAL_STARTED, onAnotherTutorial);
    };
  }, [demoPhase, sceneRef, skipDemo, stopDemo]);

  useLayoutEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    (flipped ? backButton : frontButton).current?.focus({ preventScroll: true });
  }, [flipped]);

  if (!intelligence) return null;

  const tier = intelligence.rarity?.tier || "common";
  const colors = RARITY_COLORS[tier] || RARITY_COLORS.common;
  const listing = intelligence.listing || {};
  const currency = listing.currency || "USD";
  const isSynthetic = intelligence.dataOrigin === DATA_ORIGINS.SYNTHETIC_FIXTURE;
  const isLive = !isSynthetic && (liveListing || intelligence.dataOrigin === DATA_ORIGINS.LIVE_LISTING_API);
  const market = intelligence.marketValues || {};
  const soldRange = market.verifiedSoldRange;
  const savings = market.potentialSavings;
  const evidenceConf = intelligence.evidenceConfidence || "insufficient";
  void auctionTick;
  const listedSeconds = liveSeconds != null ? liveSeconds : listing.secondsRemaining ?? listing.timeRemainingSec;
  const seconds = listing.endsAtMs != null
    ? Math.max(0, Math.ceil((listing.endsAtMs - Date.now()) / 1000))
    : listedSeconds == null
      ? listedSeconds
      : Math.max(0, Number(listedSeconds) - auctionTick);
  const photoUrl = dealCardImageUrl(listing.imageUrl);
  const isAuction = Boolean(listing.isAuction);
  const ended = isAuction && seconds != null && Number(seconds) <= 0;
  const identity = intelligence.productIdentity || {};
  const seller = intelligence.sellerEvidence || {};
  const sources = intelligence.sources || [];
  const particles = PARTICLE_COUNT[tier] || 0;
  const authenticity = intelligence.authenticity;
  const authState =
    authenticity?.cardState === "eligible" || authenticity?.cardState === "check"
      ? authenticity.cardState
      : authenticity?.state === "eligible" || authenticity?.state === "check"
        ? authenticity.state
        : null;
  const authShield = authenticity?.shieldShort || authenticity?.shortLabel;
  const authHeadline = authenticity?.shieldLabel || authenticity?.label;
  const riskWarning = authenticity?.riskWarning;
  const authEvidence = authenticity?.evidence || [];
  const moneyBack = intelligence.moneyBackGuarantee;

  const toggle = (event) => {
    manuallyExplored.current = true;
    stopDemo(false);
    moveFocus.current = event.currentTarget === document.activeElement;
    setFlipped((f) => !f);
    if (!motionOff) setCoinSpin((n) => n + 1);
  };

  return (
    <div
      ref={sceneRef}
      className={`scout-card-scene scout-card-scene--${tier} ${compact ? "scout-card-scene--compact" : ""} ${
        inView && !motionOff ? "is-in-view" : ""
      } ${inView || flipped || demoPhase ? "is-gpu-active" : "is-gpu-idle"} ${revealDelayMs > 0 ? "is-revealing" : ""} ${motionOff ? "scout-card-scene--still" : ""} ${demoPhase ? "is-demo-playing" : ""} ${className}`}
      data-deal-card-tutorial-target={liveTutorialTarget ? "" : undefined}
      onPointerDownCapture={demoPhase === "back" ? (event) => {
        if (event.currentTarget.contains(event.target)) stopDemo(false);
      } : undefined}
      onWheelCapture={demoPhase === "back" ? () => stopDemo(false) : undefined}
      onFocusCapture={demoPhase === "back" ? (event) => {
        if (event.currentTarget.contains(event.target) && event.target !== frontButton.current) stopDemo(false);
      } : undefined}
      style={{
        "--rarity-edge": colors.edge,
        "--rarity-glow": colors.glow,
        "--reveal-delay": `${revealDelayMs}ms`,
      }}
    >
      <div
        ref={tilt.ref}
        className="scout-card-tilt"
        onPointerMove={motionOff || demoPhase ? undefined : tilt.onPointerMove}
        onPointerLeave={tilt.onPointerLeave}
      >
        <button
          type="button"
          ref={frontButton}
          className="scout-coin"
          onClick={toggle}
          aria-label={`Tap to reveal stats${listing.title ? `: ${listing.title}` : ""}`}
        >
          <img key={coinSpin} className={coinSpin > 0 ? "is-spin" : ""} src={coinImage} alt="" draggable="false" />
        </button>

        <div className="scout-card-stage">
          <div className={`scout-card ${flipped ? "is-flipped" : ""}`}>
          <div className="scout-card-face scout-card-face--front" aria-hidden={flipped} inert={flipped ? "" : undefined}>
            <span className="scout-card-frame" aria-hidden />
            <div className="scout-card-photo">
              <span className="scout-card-holo" aria-hidden />
              {tier === "legendary" || tier === "mythic" ? <span className="scout-card-rays" aria-hidden /> : null}
              {particles > 0 ? (
                <span className="scout-card-particles" aria-hidden>
                  {Array.from({ length: particles }).map((_, i) => (
                    <i key={i} style={{ "--p": i }} />
                  ))}
                </span>
              ) : null}
              {photoUrl && failedImage !== photoUrl ? (
                <img
                  src={photoUrl}
                  alt={listing.title || "Listing photo"}
                  loading="lazy"
                  decoding="async"
                  draggable="false"
                  onError={() => setFailedImage(photoUrl)}
                />
              ) : (
                <div className="scout-card-photo__empty">
                  {listing.imageUrl ? "Photo unavailable" : "No photo provided"}
                </div>
              )}
              <span className="scout-market-badge" aria-label="eBay marketplace">
                <span className="scout-ebay-e">e</span>
                <span className="scout-ebay-b">b</span>
                <span className="scout-ebay-a">a</span>
                <span className="scout-ebay-y">y</span>
              </span>
              <span className="scout-status-pill">{listingFormatBadge(listing)}</span>
              {isAuction && seconds != null ? (
                <span className={`scout-status-pill ${ended ? "is-ended" : Number(seconds) < 300 ? "is-urgent" : ""}`}>
                  {ended ? "Auction ended" : `Ends ${fmtTime(seconds)}`}
                </span>
              ) : null}
            </div>

            <div className="scout-card-body">
              <div className="scout-card-rarity-row">
                <span className="scout-rarity-pill">{colors.label}</span>
                <span className="scout-card-price">{money(listing.price, currency)}</span>
              </div>
              <DealCardFacts intelligence={intelligence} />
              {moneyBack?.applicable ? (
                <EbayMoneyBackGuaranteeChip intelligence={intelligence} compact={compact} />
              ) : null}
              {authState ? (
                <span
                  className={`scout-auth-chip scout-auth-chip--${authState} scout-auth-shield`}
                  data-auth-state={authState}
                  aria-label={authHeadline || authShield}
                >
                  <span className="scout-auth-shield__icon" aria-hidden>
                    🛡
                  </span>
                  {authShield}
                </span>
              ) : null}
              {riskWarning ? (
                <span
                  className={`scout-risk-chip scout-risk-chip--${riskWarning.level || "elevated"}`}
                  role="status"
                >
                  {riskWarning.label}
                </span>
              ) : null}
              {isSynthetic ? <p className="scout-card-origin scout-card-origin--demo">Synthetic fixture — not a live deal.</p> : null}
              {isLive ? (
                <p className="scout-card-origin">{listing.isAlertSnapshot
                  ? "Saved eBay alert match · check the listing for current details."
                  : "Live eBay listing · intelligence from available Final10 signals."}</p>
              ) : null}
              <p className="scout-card-hint" aria-hidden>
                Flip the coin
              </p>
            </div>
          </div>

          <div className="scout-card-face scout-card-face--back" aria-hidden={!flipped} inert={!flipped ? "" : undefined}>
            <span className="scout-card-frame" aria-hidden />
            <button type="button" ref={backButton} className="scout-card-flip-back" onClick={toggle}>
              Show card front
            </button>
            <div className="scout-card-back-scroll" onWheel={stop} onTouchMove={stop}>
              <div className="scout-back-header">
                <span className="scout-rarity-pill">{colors.label}</span>
                <span className="scout-back-conf">
                  Evidence: <strong>{evidenceConf}</strong>
                </span>
              </div>
              <p className="scout-back-note">Evidence confidence is rated separately from card rarity.</p>
              <SavvyCashbackPreview compact />
              {listing.listingId ? <p className="scout-back-id">Listing ID {listing.listingId}</p> : null}

              <section className="scout-back-section" aria-label="Pricing">
                <h3>Pricing</h3>
                <div className="scout-stat">
                  <span>{listing.isAlertSnapshot ? "Price at match" : listing.isCurrentBid ? "Current bid" : "Listing price"}</span>
                  <span>
                    {money(intelligence.totalCost?.itemPrice ?? listing.price, currency)}{" "}
                    <ClaimTag kind={isSynthetic ? "synthetic" : "listed"} />
                  </span>
                </div>
                <div className="scout-stat">
                  <span>Total disclosed cost</span>
                  <span>
                    {money(intelligence.totalCost?.disclosedTotal, currency)}
                    {intelligence.totalCost?.complete ? "" : " (partial)"}
                  </span>
                </div>
                {!intelligence.totalCost?.complete ? (
                  <p className="scout-back-warn">Shipping or fees not fully disclosed — confirm on the listing.</p>
                ) : null}
              </section>

              <section className="scout-back-section" aria-label="Comparable sales">
                <h3>Completed-sales evidence</h3>
                <div className="scout-stat">
                  <span>Sold range</span>
                  <span>
                    {soldRange ? (
                      <>
                        {money(soldRange.low, currency)} – {money(soldRange.high, currency)}{" "}
                        <ClaimTag kind={isSynthetic ? "synthetic" : "verified"} />
                      </>
                    ) : (
                      <ClaimTag kind="unverified" />
                    )}
                  </span>
                </div>
                {market.soldComparableCount ? (
                  <div className="scout-stat">
                    <span>Comparables</span>
                    <span>{market.soldComparableCount} completed sales</span>
                  </div>
                ) : null}
                <div className="scout-stat">
                  <span>Potential savings</span>
                  <span>
                    {savings?.amount > 0 ? (
                      <>
                        {money(savings.amount, currency)}
                        {Number.isFinite(savings.pct) ? ` (~${Math.round(savings.pct)}%)` : ""}{" "}
                        <ClaimTag kind="estimate" />
                      </>
                    ) : (
                      <ClaimTag kind="insufficient" />
                    )}
                  </span>
                </div>
                {(market.limitations || []).map((w) => (
                  <p key={w} className="scout-back-muted">
                    {w}
                  </p>
                ))}
              </section>

              <section className="scout-back-section" aria-label="Seller">
                <h3>Seller trust</h3>
                <div className="scout-stat">
                  <span>Assessment</span>
                  <span>{seller.trustLevel || "unknown"}</span>
                </div>
                {(seller.warnings || []).map((w) => (
                  <p key={w} className="scout-back-warn">
                    ⚠ {w}
                  </p>
                ))}
              </section>

              <EbayMoneyBackGuaranteeBackSection moneyBackGuarantee={moneyBack} />

              {authState ? (
                <section
                  className={`scout-back-section scout-auth-section scout-auth-section--${authState}`}
                  aria-label="eBay Authenticity Guarantee"
                  data-auth-state={authState}
                >
                  <h3>{authHeadline}</h3>
                  {authState === "eligible" ? (
                    <>
                      <p className="scout-back-insight">
                        eBay confirmed Authenticity Guarantee eligibility on this listing payload. Eligibility means eBay
                        arranges authentication after purchase — this item has not been authenticated yet.
                      </p>
                      <p className="scout-back-muted">Open eBay listing to verify Authenticity Guarantee.</p>
                    </>
                  ) : (
                    <>
                      <p className="scout-back-insight">{AUTHENTICITY_CHECK_EXPLANATION}</p>
                      <p className="scout-back-muted">
                        Open eBay listing to verify Authenticity Guarantee.{" "}
                        {listing.isAlertSnapshot
                          ? "Saved alert match — program details may have changed."
                          : "Listing data did not confirm program eligibility."}
                      </p>
                    </>
                  )}
                  {authenticity?.risk?.headline ? (
                    <p className="scout-back-warn">{authenticity.risk.headline}</p>
                  ) : null}
                  {authEvidence.length ? (
                    <ul className="scout-back-list">
                      {authEvidence.map((row) => (
                        <li key={row.id}>
                          {row.label}{" "}
                          <span className="scout-back-muted">
                            ({row.source === "ebay_qualified_programs" || row.source === "ebay_seller_fields"
                              ? "eBay API"
                              : "Scout estimate"}
                            )
                          </span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  <p className="scout-back-muted">
                    Not inferred from brand, title, price or category alone. Separate from seller trust, pricing
                    confidence and card rarity.
                  </p>
                </section>
              ) : null}

              <StockXMarketIntelligenceSection listing={listing} flipped={flipped} />

              <section className="scout-back-section" aria-label="Product identity">
                <h3>Product identity</h3>
                <div className="scout-stat">
                  <span>Match</span>
                  <span>
                    {identity.brand || identity.model
                      ? [identity.brand, identity.model].filter(Boolean).join(" ")
                      : "Not identified"}
                  </span>
                </div>
                <div className="scout-stat">
                  <span>Confidence</span>
                  <span>{identity.confidence || "insufficient"}</span>
                </div>
              </section>

              {intelligence.scoutInsight ? (
                <section className="scout-back-section" aria-label="Scout insight">
                  <h3>Savvy Scout insight</h3>
                  <p className="scout-back-insight">{intelligence.scoutInsight}</p>
                </section>
              ) : null}

              {showWhy ? (
                <section className="scout-back-section" aria-label="Why this rarity">
                  <h3>Why {colors.label}</h3>
                  <ul className="scout-back-list">
                    {(intelligence.rarity?.explanation || ["No rarity explanation recorded."]).map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                  {(intelligence.recommendedVerification || []).length ? (
                    <>
                      <h3>Before you buy</h3>
                      <ul className="scout-back-list">
                        {intelligence.recommendedVerification.map((x) => (
                          <li key={x}>{x}</li>
                        ))}
                      </ul>
                    </>
                  ) : null}
                </section>
              ) : null}

              <section className="scout-back-section" aria-label="Sources">
                <h3>Sources</h3>
                {sources.length ? (
                  sources.map((s) => (
                    <p key={s.url || s.label} className="scout-back-muted">
                      {s.url ? (
                        <a href={s.url} target="_blank" rel="noreferrer" onClick={stop}>
                          {s.label || s.url}
                        </a>
                      ) : (
                        s.label
                      )}
                    </p>
                  ))
                ) : (
                  <p className="scout-back-muted">No external sources attached.</p>
                )}
                <p className="scout-back-muted">Observed {fmtObserved(intelligence.dataFreshness?.observedAt)}</p>
              </section>
            </div>

            <div className="scout-card-actions">
              {listing.sourceUrl ? (
                <a href={listing.sourceUrl} target="_blank" rel="noreferrer" onClick={stop} className="is-primary">
                  View Deal
                </a>
              ) : null}
              {onSave ? (
                <button
                  type="button"
                  onClick={(e) => {
                    stop(e);
                    onSave(e);
                  }}
                  aria-pressed={saved}
                  disabled={saving}
                >
                  {saved ? "On Watchlist" : saving ? "Saving…" : "Add to Watchlist"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={(e) => {
                  stop(e);
                  setShowWhy((v) => !v);
                }}
                aria-expanded={showWhy}
              >
                Why This Matters
              </button>
            </div>
          </div>
        </div>
        </div>
      </div>
      {demoPhase || liveTutorialTarget || manualTutorial ? (
        <DealCardFlipTutorialPortal
          phase={demoPhase}
          still={still}
          coinRef={frontButton}
          sceneRef={sceneRef}
          onSkip={skipDemo}
        />
      ) : null}
    </div>
  );
}

export default memo(ScoutDealCard);