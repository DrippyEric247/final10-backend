import React, { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import ScoutDealCard from "../components/scoutCards/ScoutDealCard";
import {
  addDealCardToCollection,
  getDealCardCollection,
  libraryEntryToIntelligence,
  recordDealCardResale,
  verifyDealCardPurchase,
} from "../lib/dealCardLibraryClient";
import "../components/scoutCards/scoutCards.css";

const EMPTY = {
  listingId: "",
  title: "",
  purchasePrice: "",
  purchaseDate: "",
  url: "",
  image: "",
  rarityTier: "",
};

export default function DealCardCollection() {
  const location = useLocation();
  const [items, setItems] = useState([]);
  const [form, setForm] = useState(EMPTY);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [resalePrice, setResalePrice] = useState({});

  const load = async () => {
    const rows = await getDealCardCollection();
    setItems(rows);
  };

  useEffect(() => {
    const seed = location.state?.fromWatch;
    if (seed?.listingId) {
      setForm({
        ...EMPTY,
        listingId: seed.listingId,
        title: seed.title || "",
        url: seed.url || "",
        image: seed.image || "",
        rarityTier: seed.rarityTier || "",
        purchasePrice: seed.price != null ? String(seed.price) : "",
      });
    }
    void load().catch((err) => setError(err?.response?.data?.message || "The collection could not be loaded."));
  }, [location.state]);

  const set = (key) => (event) => setForm((prev) => ({ ...prev, [key]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    setError("");
    setNotice("");
    try {
      const result = await addDealCardToCollection({
        ...form,
        purchasePrice: form.purchasePrice,
        purchaseDate: form.purchaseDate || undefined,
        cardSnapshot: form.rarityTier ? { rarityTier: form.rarityTier } : undefined,
      });
      if (!result?.item?.listingId) {
        setError("The collection was not confirmed by the server.");
        return;
      }
      setNotice(result.message);
      setForm(EMPTY);
      await load();
    } catch (err) {
      setError(err?.response?.data?.message || err?.message || "The purchase could not be saved.");
    }
  };

  const verify = async (listingId) => {
    setError("");
    setNotice("");
    try {
      const result = await verifyDealCardPurchase(listingId);
      setNotice(result.message);
      await load();
    } catch (err) {
      setError(err?.response?.data?.message || "Verification could not be checked.");
    }
  };

  return (
    <div className="deal-library">
      <p className="deal-library__kicker">Savvy Universe</p>
      <h1>Deal Card Collection</h1>
      <p>Cards for products you purchased. A listing visit stays a visit until purchase evidence verifies it.</p>
      <Link to="/deal-card-watchlist">Deal Card Watchlist</Link>
      <form className="deal-library__form" onSubmit={submit}>
        <label>Listing reference<input value={form.listingId} onChange={set("listingId")} required /></label>
        <label>Product<input value={form.title} onChange={set("title")} /></label>
        <label>Purchase price<input inputMode="decimal" value={form.purchasePrice} onChange={set("purchasePrice")} /></label>
        <label>Purchase date<input type="date" value={form.purchaseDate} onChange={set("purchaseDate")} /></label>
        <button type="submit">Save purchase</button>
      </form>
      {error ? <p className="deal-library__error" role="alert">{error}</p> : null}
      {notice ? <p role="status">{notice}</p> : null}
      <div className="deal-library__grid">
        {items.map((entry) => {
          const intelligence = libraryEntryToIntelligence(entry);
          if (!intelligence) return null;
          const verified = entry.verificationStatus === "verified";
          return (
            <article key={entry.listingId} className="deal-library__item">
              <ScoutDealCard intelligence={intelligence} liveListing={false} />
              <p>{verified ? "Verified collected card" : "Pending verification"}</p>
              <p>Purchase price: {entry.purchasePrice != null ? `$${entry.purchasePrice}` : "Not specified"}</p>
              <p>Purchase date: {entry.purchaseDate ? new Date(entry.purchaseDate).toLocaleDateString() : "Not specified"}</p>
              <p>Estimated market value: {entry.estimatedMarketValue != null ? `$${entry.estimatedMarketValue}` : "Not specified"}</p>
              <p>Status: {entry.heldStatus === "resold" ? "Resold" : "In collection"}</p>
              {entry.future ? <p>Prepared for a future Seller Card, annual recap, and showcase.</p> : null}
              <div className="deal-library__actions">
                {entry.url ? <a href={entry.url} target="_blank" rel="noreferrer">View Deal</a> : null}
                <button type="button" onClick={() => void verify(entry.listingId)}>Check verification</button>
                <input
                  inputMode="decimal"
                  placeholder="Resale price"
                  value={resalePrice[entry.listingId] || ""}
                  onChange={(event) => setResalePrice((prev) => ({ ...prev, [entry.listingId]: event.target.value }))}
                />
                <button
                  type="button"
                  onClick={() => void recordDealCardResale(entry.listingId, { price: resalePrice[entry.listingId] }).then(load)}
                >
                  Record resale
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
