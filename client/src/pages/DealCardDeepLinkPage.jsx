import React, { useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import ScoutDealCard from "../components/scoutCards/ScoutDealCard";
import { listingToDealIntelligence } from "../lib/listingToDealIntelligence";
import { watchPayloadFromItem } from "../lib/dealCardLibraryClient";
import promotionService from "../services/promotionService";
import api from "../services/authService";
import "../components/scoutCards/scoutCards.css";

const STATUS_COPY = {
  sold: "This listing has sold.",
  expired: "This auction has ended.",
  unavailable: "This listing is no longer available.",
};

export default function DealCardDeepLinkPage() {
  const { marketplace, listingId } = useParams();
  const [listing, setListing] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError("");
    api
      .get(`/deal-cards/live/${encodeURIComponent(marketplace || "")}/${encodeURIComponent(listingId || "")}`)
      .then((res) => {
        if (!cancelled) setListing(res.data?.listing || null);
      })
      .catch((err) => {
        if (!cancelled) {
          setListing(null);
          setError(err?.response?.data?.message || "This Deal Card could not be rechecked.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [marketplace, listingId]);

  const intelligence = useMemo(() => {
    if (!listing || listing.listingStatus === "unavailable" || !listing.title) return null;
    return listingToDealIntelligence({
      itemId: listing.listingId,
      title: listing.title,
      price: listing.price,
      currency: listing.currency,
      condition: listing.condition,
      imageUrl: listing.imageUrl,
      itemWebUrl: listing.itemWebUrl,
      sellerFeedbackPercent: listing.sellerFeedbackPercent,
      sellerFeedbackCount: listing.sellerFeedbackCount,
      sellerUsername: listing.sellerUsername,
      isAuction: listing.isAuction,
      isBuyNow: listing.isBuyNow,
      itemEndDate: listing.itemEndDate,
      secondsRemaining: listing.secondsRemaining,
      bidCount: listing.bidCount,
      buyingOptions: listing.buyingOptions,
      shippingSummary: listing.shippingSummary,
      freeShipping: listing.shippingSummary === "Free shipping",
    });
  }, [listing]);

  async function saveCard() {
    if (!listing?.listingId || saving) return;
    setSaving(true);
    try {
      await promotionService.watchListing(listing.listingId, {
        ...watchPayloadFromItem(
          {
            itemId: listing.listingId,
            title: listing.title,
            price: listing.price,
            imageUrl: listing.imageUrl,
            itemWebUrl: listing.itemWebUrl,
            condition: listing.condition,
          },
          intelligence
        ),
        url: listing.itemWebUrl || "",
      });
      setSaved(true);
    } catch {
      setError("Could not add this card to your watchlist.");
    } finally {
      setSaving(false);
    }
  }

  const status = listing?.listingStatus;
  const statusCopy = STATUS_COPY[status] || "";

  return (
    <main className="scout-cards-page" style={{ maxWidth: 520, margin: "0 auto", padding: "16px 12px 48px" }}>
      <p style={{ margin: "0 0 12px" }}>
        <Link to="/alerts">Back to alerts</Link>
      </p>
      {loading ? <p>Rechecking this listing…</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      {statusCopy ? (
        <p role="status" style={{ padding: "10px 12px", border: "1px solid #f5b942", borderRadius: 12, color: "#f5b942" }}>
          {statusCopy}
          {listing?.price != null ? ` Last checked price: $${Number(listing.price).toFixed(2)}.` : ""}
        </p>
      ) : null}
      {intelligence ? (
        <>
          <ScoutDealCard
            intelligence={intelligence}
            liveListing
            onSave={saveCard}
            saved={saved}
            saving={saving}
          />
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", marginTop: 16 }}>
            <button type="button" onClick={saveCard} disabled={saved || saving}>
              {saved ? "On Watchlist" : saving ? "Saving…" : "Add to Watchlist"}
            </button>
            {listing?.itemWebUrl && status === "available" ? (
              <a href={listing.itemWebUrl} target="_blank" rel="noreferrer">
                Continue to {listing.marketplaceLabel || "marketplace"}
              </a>
            ) : null}
          </div>
        </>
      ) : null}
      {!loading && !intelligence && !error ? (
        <p>This listing could not be shown as a Deal Card.</p>
      ) : null}
    </main>
  );
}
