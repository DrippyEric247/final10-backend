import React, { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import ScoutDealCard from "../components/scoutCards/ScoutDealCard";
import {
  getDealCardWatchlist,
  libraryEntryToIntelligence,
  refreshDealCardWatchlist,
  removeDealCardWatch,
  setDealCardPriceAlert,
} from "../lib/dealCardLibraryClient";
import "../components/scoutCards/scoutCards.css";

function secondsLeft(endsAt, now) {
  if (!endsAt) return null;
  const ms = new Date(endsAt).getTime() - now;
  return Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : null;
}

export default function DealCardWatchlist() {
  const [items, setItems] = useState([]);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [now, setNow] = useState(Date.now());

  const load = async () => {
    setError("");
    setLoading(true);
    try {
      setItems(await getDealCardWatchlist());
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "The watchlist could not be loaded.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const refresh = async () => {
    setError("");
    try {
      const next = await refreshDealCardWatchlist();
      if (Array.isArray(next)) setItems(next);
    } catch (err) {
      setError(err?.response?.data?.message || "Live prices could not be refreshed. Saved cards are still here.");
    }
  };

  return (
    <div className="deal-library">
      <p className="deal-library__kicker">Savvy Scout</p>
      <h1>Deal Card Watchlist</h1>
      <p>Saved deal cards stay here, including listings that sell or expire.</p>
      <div className="deal-library__actions">
        <button type="button" onClick={() => void refresh()}>Refresh live prices</button>
        <Link to="/deal-card-collection">Deal Card Collection</Link>
      </div>
      {error ? <p className="deal-library__error" role="alert">{error}</p> : null}
      {loading ? <p>Loading saved cards…</p> : null}
      {!loading && items.length === 0 ? <p>No saved cards yet. Use Add to Watchlist on a Deal Card.</p> : null}
      <div className="deal-library__grid">
        {items.map((entry) => {
          const intelligence = libraryEntryToIntelligence(entry);
          if (!intelligence) return null;
          const live = entry.isAuction ? secondsLeft(entry.endsAt, now) : null;
          return (
            <article key={entry.listingId} className="deal-library__item">
              <ScoutDealCard intelligence={intelligence} liveListing liveSeconds={live} />
              <p>Availability: {entry.availabilityStatus || "Saved"}</p>
              {entry.priceDrop ? (
                <p>Price dropped from ${entry.priceDrop.from} to ${entry.priceDrop.to}.</p>
              ) : null}
              <div className="deal-library__actions">
                <button
                  type="button"
                  onClick={() => void setDealCardPriceAlert(entry.listingId, !entry.priceAlert).then(load)}
                >
                  {entry.priceAlert ? "Price-drop alert on" : "Turn on price-drop alert"}
                </button>
                <Link to="/deal-card-collection" state={{ fromWatch: entry }}>I bought this</Link>
                <button type="button" onClick={() => void removeDealCardWatch(entry.listingId).then(load)}>Remove</button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
