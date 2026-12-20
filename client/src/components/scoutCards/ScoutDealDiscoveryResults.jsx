import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import SavvyPackOpening from "./SavvyPackOpening";
import ScoutDealCard, { formatListingPrice } from "./ScoutDealCard";
import { listingToDealIntelligence } from "../../lib/listingToDealIntelligence";
import useDealCardFlipTutorialClaim from "../../hooks/useDealCardFlipTutorialClaim";
import {
  isScoutPackOpened,
  markManyScoutPacksOpened,
  markScoutCardsUnwrapped,
  readScoutUnwrappedIds,
  readScoutViewPrefs,
  writeScoutViewPrefs,
} from "../../lib/scoutDealOpenState";
import "./scoutCards.css";

export const PACK_SIZE = 6;

function listingKey(item) {
  return String(item?.itemId ?? item?.id ?? item?.title ?? "").trim();
}

function fmtShort(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  if (s >= 3600) return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
  return `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

export function chunkIntoPacks(rows, size = PACK_SIZE) {
  const capacity = Number.isSafeInteger(size) && size > 0 ? size : PACK_SIZE;
  const packs = [];
  for (let i = 0; i < rows.length; i += capacity) {
    const cards = rows.slice(i, i + capacity);
    packs.push({ key: JSON.stringify(cards.map((c) => c.key)), cards });
  }
  return packs;
}

function ScoutDealListRow({ intelligence, onSave, saved, saving, badge, liveSeconds }) {
  const listing = intelligence?.listing || {};
  const url = listing.sourceUrl;
  return (
    <article className="scout-deal-list-row">
      <div
        className="scout-deal-list-row__thumb"
        style={{ backgroundImage: listing.imageUrl ? `url(${listing.imageUrl})` : undefined }}
        role="img"
        aria-label={listing.title || "Listing"}
      />
      <div className="scout-deal-list-row__body">
        {badge ? <div className="scout-deal-list-row__badge">{badge}</div> : null}
        <h4 className="scout-deal-list-row__title">{listing.title}</h4>
        <p className="scout-deal-list-row__meta">
          {intelligence?.rarity?.tier ? `${intelligence.rarity.tier} · ` : ""}
          Evidence: {intelligence?.evidenceConfidence || "—"}
          {listing.isAuction && liveSeconds != null
            ? liveSeconds > 0 ? ` · Ends in ${fmtShort(liveSeconds)}` : " · Auction ended"
            : ""}
        </p>
        <p className="scout-deal-list-row__price">
          {listing.price != null ? formatListingPrice(listing.price, listing.currency) : "—"}
          {!intelligence?.marketValues?.verifiedSoldRange ? " · Sold range not verified" : ""}
        </p>
      </div>
      <div className="scout-deal-list-row__actions">
        {url ? (
          <a href={url} target="_blank" rel="noreferrer" className="scout-deal-list-row__btn">
            View on eBay
          </a>
        ) : null}
        {onSave ? (
          <button type="button" className="scout-deal-list-row__btn" onClick={onSave} disabled={saved || saving}>
            {saved ? "On Watchlist" : saving ? "Saving…" : "Add to Watchlist"}
          </button>
        ) : null}
      </div>
    </article>
  );
}

/**
 * Cinematic pack grid / list for live listing discovery. Each card maps to exactly one real listing.
 */
export default function ScoutDealDiscoveryResults({
  entries = [],
  liveTick = 0,
  viewMode: controlledViewMode,
  skipAnimation: controlledSkip,
  onViewPrefsChange,
  openAllSignal = 0,
  renderListRow,
  onSave,
  savedKeys,
  onPackOpened,
  packSize = PACK_SIZE,
  className = "",
}) {
  const [prefs, setPrefs] = useState(() => readScoutViewPrefs());
  const [openedHere, setOpenedHere] = useState(() => new Set());
  const [localSaved, setLocalSaved] = useState(() => new Set());
  const [savingKeys, setSavingKeys] = useState(() => new Set());
  const pendingSaves = useRef(new Set());
  const claimFlipTutorial = useDealCardFlipTutorialClaim();

  const viewMode = controlledViewMode ?? prefs.viewMode;
  const skipAnimation = controlledSkip ?? prefs.skipAnimation;

  const intelCache = useRef(new WeakMap());
  const prepared = useMemo(
    () => {
      const seen = new Set();
      return entries.flatMap((entry) => {
        if (!entry.item || typeof entry.item !== "object") return [];
        const key = String(entry.key || listingKey(entry.item));
        if (!key || seen.has(key)) return [];
        seen.add(key);
        const skipEnrich = Boolean(entry.skipEnrich);
        let cached = intelCache.current.get(entry.item);
        if (!cached || cached.skipEnrich !== skipEnrich) {
          cached = { skipEnrich, intelligence: listingToDealIntelligence(entry.item, { skipEnrich }) };
          intelCache.current.set(entry.item, cached);
        }
        return [{ ...entry, key, intelligence: cached.intelligence }];
      });
    },
    [entries]
  );

  const packs = useMemo(() => chunkIntoPacks(prepared, packSize), [prepared, packSize]);

  const liveSecondsFor = useCallback((row) => {
    const listing = row.intelligence?.listing;
    if (!listing?.isAuction) return null;
    if (listing.endsAtMs != null) return Math.max(0, Math.ceil((listing.endsAtMs - Date.now()) / 1000));
    return listing.secondsRemaining == null
      ? null
      : Math.max(0, listing.secondsRemaining - Math.max(0, liveTick));
  }, [liveTick]);

  const updatePrefs = useCallback(
    (partial) => {
      const next = writeScoutViewPrefs(partial, prefs);
      setPrefs(next);
      if (onViewPrefsChange) onViewPrefsChange(next);
    },
    [onViewPrefsChange, prefs]
  );

  const rememberOpened = useCallback((keys) => {
    markManyScoutPacksOpened(keys);
    setOpenedHere((prev) => new Set([...prev, ...keys]));
  }, []);
  const [unwrappedHere, setUnwrappedHere] = useState(() => new Set());
  const rememberUnwrapped = useCallback((keys) => {
    markScoutCardsUnwrapped(keys);
    setUnwrappedHere((prev) => new Set([...prev, ...keys]));
  }, []);
  const [storedUnwrapped] = useState(readScoutUnwrappedIds);
  const [forceOpened, setForceOpened] = useState(() => new Set());
  const handleOpenAll = useCallback(() => {
    const keys = prepared.map((p) => p.key);
    rememberOpened(keys);
    rememberUnwrapped(keys);
    setForceOpened((prev) => new Set([...prev, ...keys]));
  }, [prepared, rememberOpened, rememberUnwrapped]);

  const handledOpenAll = useRef(0);
  useEffect(() => {
    if (openAllSignal > 0 && openAllSignal !== handledOpenAll.current && prepared.length) {
      handledOpenAll.current = openAllSignal;
      handleOpenAll();
    }
  }, [openAllSignal, handleOpenAll, prepared.length]);

  const saveState = useRef(null);
  saveState.current = { onSave, savedKeys, localSaved };
  const saveRow = useCallback(async (row, event) => {
    const { onSave: save, savedKeys: authoritativeKeys, localSaved: localKeys } = saveState.current;
    if (!save || (authoritativeKeys ?? localKeys).has(row.key) || pendingSaves.current.has(row.key)) return;
    const rect = event?.currentTarget?.getBoundingClientRect();
    const origin = rect ? { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 } : undefined;
    pendingSaves.current.add(row.key);
    setSavingKeys(new Set(pendingSaves.current));
    try {
      const result = await save(row.item, origin);
      if (result !== false && !authoritativeKeys) setLocalSaved((prev) => new Set(prev).add(row.key));
    } catch {
      // The surface owns the error message; leave the action available for retry.
    } finally {
      pendingSaves.current.delete(row.key);
      setSavingKeys(new Set(pendingSaves.current));
    }
  }, []);
  const handlers = useMemo(() => new Map(prepared.map((row) => [row.key, (event) => saveRow(row, event)])), [prepared, saveRow]);
  const isSaved = (row) => (savedKeys ?? localSaved).has(row.key);
  const saveHandlerFor = (row) => onSave && row.intelligence.listing.sourceUrl ? handlers.get(row.key) : undefined;

  if (!prepared.length) return null;

  const renderCard = (row, revealDelayMs, tutorialAfterUnwrap) => (
    <div className="scout-discovery__card">
      {row.bestMoveBadge ? <div className="scout-discovery__best-move">{row.bestMoveBadge}</div> : null}
      <ScoutDealCard
        intelligence={row.intelligence}
        liveListing
        compact
        liveSeconds={row.intelligence?.listing?.secondsRemaining ?? null}
        revealDelayMs={revealDelayMs}
        claimUnwrapTutorial={tutorialAfterUnwrap ? claimFlipTutorial : null}
        onSave={saveHandlerFor(row)}
        saved={isSaved(row)}
        saving={savingKeys.has(row.key)}
        motionOff={skipAnimation}
      />
    </div>
  );

  return (
    <div className={`scout-discovery ${className}`}>
      <div className="scout-discovery__toolbar" role="group" aria-label="Deal card view options">
        <span className="scout-discovery__toolbar-label">Scout cards</span>
        <button
          type="button"
          className={viewMode === "cards" ? "is-active" : ""}
          aria-pressed={viewMode === "cards"}
          onClick={() => updatePrefs({ viewMode: "cards" })}
        >
          Cards
        </button>
        <button
          type="button"
          className={viewMode === "list" ? "is-active" : ""}
          aria-pressed={viewMode === "list"}
          onClick={() => updatePrefs({ viewMode: "list" })}
        >
          List view
        </button>
        <button type="button" onClick={handleOpenAll}>
          Reveal All
        </button>
        <label className="scout-discovery__skip">
          <input
            type="checkbox"
            checked={skipAnimation}
            onChange={(e) => updatePrefs({ skipAnimation: e.target.checked })}
          />
          Skip animation
        </label>
      </div>

      {viewMode === "list" ? (
        <div className="scout-discovery__list">
          {prepared.map((row) =>
            renderListRow ? (
              <React.Fragment key={row.key}>{renderListRow(row)}</React.Fragment>
            ) : (
              <ScoutDealListRow
                key={row.key}
                intelligence={row.intelligence}
                badge={row.bestMoveBadge}
                liveSeconds={liveSecondsFor(row)}
                onSave={saveHandlerFor(row)}
                saved={isSaved(row)}
                saving={savingKeys.has(row.key)}
              />
            )
          )}
        </div>
      ) : (
        <div className="scout-discovery__packs">
          {packs.map((pack, idx) => {
            const openedCards = new Set(pack.cards.filter((c) => openedHere.has(c.key) || isScoutPackOpened(c.key)).map((c) => c.key));
            const opened = openedCards.size === pack.cards.length;
            const unwrappedCards = new Set(
              pack.cards.filter((c) => unwrappedHere.has(c.key) || storedUnwrapped.has(c.key)).map((c) => c.key)
            );
            const auctionSecs = pack.cards.map(liveSecondsFor).filter((s) => s > 0);
            const soonest = auctionSecs.length ? Math.min(...auctionSecs) : null;
            return (
              <SavvyPackOpening
                key={pack.key}
                cards={pack.cards}
                label={packs.length > 1 ? `Savvy Deal Pack ${idx + 1}` : "Savvy Deal Pack"}
                opened={opened}
                openedCards={openedCards}
                revealImmediately={pack.cards.every((c) => forceOpened.has(c.key))}
                skipAnimation={skipAnimation}
                summary={soonest != null ? `Soonest auction ends in ${fmtShort(soonest)}` : null}
                onOpen={() => {
                  rememberOpened(pack.cards.map((c) => c.key));
                  if (onPackOpened) {
                    pack.cards.filter((c) => !openedCards.has(c.key)).forEach((c) => onPackOpened(c.item));
                  }
                }}
                unwrappedCards={unwrappedCards}
                onUnwrap={rememberUnwrapped}
                renderCard={renderCard}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}