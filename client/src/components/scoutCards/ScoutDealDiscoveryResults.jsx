import React, { useCallback, useMemo, useState } from "react";
import SavvyDealPack from "./SavvyDealPack";
import ScoutDealCard from "./ScoutDealCard";
import { listingToDealIntelligence } from "../../lib/listingToDealIntelligence";
import {
  isScoutPackOpened,
  markScoutPackOpened,
  markManyScoutPacksOpened,
  readScoutViewPrefs,
  writeScoutViewPrefs,
} from "../../lib/scoutDealOpenState";
import { resolveDirectItemUrl } from "../../lib/bestMoveListingValidation";
import "./scoutCards.css";

function listingKey(item) {
  return String(item?.itemId ?? item?.id ?? item?.title ?? "").trim();
}

function withLiveSeconds(item, liveTick) {
  if (!item) return item;
  const base = item.secondsRemaining != null ? item.secondsRemaining : item.timeRemaining;
  const sec = Number(base);
  if (!Number.isFinite(sec)) return item;
  return { ...item, secondsRemaining: Math.max(0, sec - liveTick) };
}

function ScoutDealListRow({ intelligence, item, onSave, badge }) {
  const listing = intelligence?.listing || {};
  const url = listing.sourceUrl || resolveDirectItemUrl(item);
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
          {listing.secondsRemaining != null ? ` · Ends in ${listing.secondsRemaining}s` : ""}
        </p>
        <p className="scout-deal-list-row__price">
          {listing.price != null ? `$${Math.round(Number(listing.price))}` : "—"}
          {!intelligence?.marketValues?.verifiedSoldRange ? " · No verified sold range" : ""}
        </p>
      </div>
      <div className="scout-deal-list-row__actions">
        {url ? (
          <a href={url} target="_blank" rel="noreferrer" className="scout-deal-list-row__btn">
            View on eBay
          </a>
        ) : null}
        {onSave ? (
          <button type="button" className="scout-deal-list-row__btn" onClick={() => onSave(item)}>
            Save
          </button>
        ) : null}
      </div>
    </article>
  );
}

/**
 * Collectible pack grid / list for live listing discovery.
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
  onPackOpened,
  className = "",
}) {
  const [prefs, setPrefs] = useState(() => readScoutViewPrefs());
  const [openRevision, setOpenRevision] = useState(0);

  const viewMode = controlledViewMode ?? prefs.viewMode;
  const skipAnimation = controlledSkip ?? prefs.skipAnimation;

  const prepared = useMemo(() => {
    return entries
      .map((entry) => {
        const item = withLiveSeconds(entry.item, liveTick);
        const key = entry.key || listingKey(item);
        if (!key) return null;
        const intelligence = listingToDealIntelligence(item, { skipEnrich: entry.skipEnrich });
        return { ...entry, key, item, intelligence };
      })
      .filter(Boolean);
  }, [entries, liveTick]);

  const updatePrefs = useCallback(
    (partial) => {
      const next = writeScoutViewPrefs(partial);
      setPrefs(next);
      if (onViewPrefsChange) onViewPrefsChange(next);
    },
    [onViewPrefsChange]
  );

  const handleOpenAll = useCallback(() => {
    markManyScoutPacksOpened(prepared.map((p) => p.key));
    setOpenRevision((n) => n + 1);
  }, [prepared]);

  React.useEffect(() => {
    if (openAllSignal > 0) handleOpenAll();
  }, [openAllSignal, handleOpenAll]);

  if (!prepared.length) return null;

  return (
    <div className={`scout-discovery ${className}`}>
      <div className="scout-discovery__toolbar" role="toolbar" aria-label="Deal card view options">
        <span className="scout-discovery__toolbar-label">Scout cards</span>
        <button
          type="button"
          className={viewMode === "cards" ? "is-active" : ""}
          onClick={() => updatePrefs({ viewMode: "cards" })}
        >
          Cards
        </button>
        <button
          type="button"
          className={viewMode === "list" ? "is-active" : ""}
          onClick={() => updatePrefs({ viewMode: "list" })}
        >
          List view
        </button>
        <button type="button" onClick={handleOpenAll}>
          Open all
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
                item={row.item}
                badge={row.bestMoveBadge}
                onSave={onSave}
              />
            )
          )}
        </div>
      ) : (
        <div className="scout-discovery__grid">
          {prepared.map((row) => {
            const opened = isScoutPackOpened(row.key);
            return (
              <div key={`${row.key}-${openRevision}`} className="scout-discovery__cell">
                {row.bestMoveBadge ? (
                  <div className="scout-discovery__best-move">{row.bestMoveBadge}</div>
                ) : null}
                {opened ? (
                  <ScoutDealCard intelligence={row.intelligence} liveListing compact />
                ) : (
                  <SavvyDealPack
                    intelligence={row.intelligence}
                    skipAnimation={skipAnimation || opened}
                    initiallyOpened={opened}
                    compact
                    onOpened={() => {
                      markScoutPackOpened(row.key);
                      if (onPackOpened) onPackOpened(row.item);
                    }}
                  />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}