import React, { useEffect, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";
import { parseApiError } from "../lib/apiErrorParsing";

const RETURN_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "https://eyespysavvy.app",
  "https://www.eyespysavvy.app",
  "https://savvytrip.app",
  "https://www.savvytrip.app",
];

function isAllowedReturnUrl(value, tripId) {
  try {
    const url = new URL(value);
    const allowed = new Set(RETURN_ORIGINS);
    const extra = String(process.env.REACT_APP_EYESPY_APP_ORIGIN || "").replace(/\/+$/, "");
    if (extra) allowed.add(extra);
    return allowed.has(url.origin) && url.pathname === "/planner" && url.searchParams.get("tripId") === tripId;
  } catch {
    return false;
  }
}

export default function TripEssentialsPage() {
  const { user, loading } = useAuth();
  const location = useLocation();
  const handoffId = new URLSearchParams(location.search).get("handoff");
  const [context, setContext] = useState(null);
  const [items, setItems] = useState([]);
  const [notice, setNotice] = useState("");
  const [savedIds, setSavedIds] = useState([]);
  const [linkLabel, setLinkLabel] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [linkCategory, setLinkCategory] = useState("luggage");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!user || !handoffId) return undefined;
    let cancelled = false;
    setBusy(true);
    setError("");
    api
      .get(`/final10/trip-essentials/handoff/${encodeURIComponent(handoffId)}`)
      .then(async ({ data }) => {
        if (cancelled) return;
        const next = data.context;
        setContext(next);
        const discovery = await api.get(`/final10/trip-essentials/trips/${encodeURIComponent(next.tripId)}/discover`);
        if (cancelled) return;
        setItems(discovery.data.items || []);
        setNotice(discovery.data.notice || "");
        const trip = await api.get(`/final10/trip-essentials/trips/${encodeURIComponent(next.tripId)}`);
        if (!cancelled) setSavedIds((trip.data.trip.savedProducts || []).map((item) => item.id));
      })
      .catch((err) => {
        if (!cancelled) setError(parseApiError(err)?.message || "This trip handoff could not be validated.");
      })
      .finally(() => {
        if (!cancelled) setBusy(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, handoffId]);

  if (loading) {
    return <div className="card">Loading your Final10 session…</div>;
  }

  if (!user) {
    return <Navigate to="/login" replace state={{ returnTo: `${location.pathname}${location.search}` }} />;
  }

  if (!handoffId) {
    return (
      <div className="card space-y-2">
        <h1 className="text-xl font-semibold">Trip essentials</h1>
        <p>Open this page from an EyeSpySavvy trip. A handoff from that trip is required.</p>
      </div>
    );
  }

  async function saveProduct(productId) {
    if (!context) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post(`/final10/trip-essentials/trips/${encodeURIComponent(context.tripId)}/selections`, {
        productId,
      });
      setSavedIds((data.trip.savedProducts || []).map((item) => item.id));
      setStatus(data.duplicate ? "Already saved on this trip." : "Saved to the trip. This does not award Savvy.");
    } catch (err) {
      setError(parseApiError(err)?.message || "Could not save that product.");
    } finally {
      setBusy(false);
    }
  }

  async function saveLink(event) {
    event.preventDefault();
    if (!context) return;
    setBusy(true);
    setError("");
    try {
      const { data } = await api.post(`/final10/trip-essentials/trips/${encodeURIComponent(context.tripId)}/selections`, {
        url: linkUrl,
        label: linkLabel,
        category: linkCategory,
      });
      setSavedIds((data.trip.savedProducts || []).map((item) => item.id));
      setLinkLabel("");
      setLinkUrl("");
      setStatus(data.duplicate ? "That link is already on this trip." : "Link saved. Saving a link does not award Savvy.");
    } catch (err) {
      setError(parseApiError(err)?.message || "Could not save that link.");
    } finally {
      setBusy(false);
    }
  }

  const returnUrl = context && isAllowedReturnUrl(context.returnUrl, context.tripId) ? context.returnUrl : "";

  return (
    <div className="mx-auto max-w-3xl space-y-4 py-6" data-testid="final10-trip-essentials">
      <div className="card space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-200">EyeSpySavvy trip</p>
        <h1 className="text-2xl font-semibold">Travel essentials</h1>
        {busy && !context ? <p>Checking the trip handoff…</p> : null}
        {error ? (
          <p className="text-sm text-rose-200" role="alert">
            {error}
          </p>
        ) : null}
        {context ? (
          <div data-testid="final10-trip-context">
            <p>
              Trip ID <span className="font-mono">{context.tripId}</span>
            </p>
            <p>
              {context.destination} · {context.departDate} to {context.returnDate}
              {context.budget != null ? ` · budget $${context.budget}` : ""}
            </p>
            <p className="text-sm opacity-80">Categories: {context.productCategories.join(", ")}</p>
          </div>
        ) : null}
      </div>

      {context ? (
        <div className="card space-y-3">
          <h2 className="text-lg font-semibold">Catalog matches</h2>
          <p className="text-sm" data-testid="catalog-notice">
            {notice || "Curated catalog. These are not live prices or reservations."}
          </p>
          <ul className="space-y-3">
            {items.map((item) => (
              <li key={item.id} className="rounded-xl border border-white/10 p-3">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="font-medium">{item.title}</p>
                    <p className="text-sm opacity-80">{item.detail}</p>
                    <p className="text-xs text-amber-100">{item.priceLabel}</p>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || savedIds.includes(item.id)}
                    onClick={() => saveProduct(item.id)}
                  >
                    {savedIds.includes(item.id) ? "Saved" : "Save to trip"}
                  </button>
                </div>
              </li>
            ))}
          </ul>
          {items.length === 0 ? <p>No catalog items match this trip’s categories.</p> : null}

          <form className="space-y-2 border-t border-white/10 pt-3" onSubmit={saveLink}>
            <h3 className="font-medium">Save a link</h3>
            <input className="input w-full" placeholder="Label" value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} />
            <input className="input w-full" placeholder="https://…" value={linkUrl} onChange={(e) => setLinkUrl(e.target.value)} />
            <select className="input w-full" value={linkCategory} onChange={(e) => setLinkCategory(e.target.value)}>
              {(context.productCategories || []).map((category) => (
                <option key={category} value={category}>
                  {category}
                </option>
              ))}
            </select>
            <button type="submit" className="btn btn-ghost" disabled={busy}>
              Save link
            </button>
          </form>
          {status ? <p role="status">{status}</p> : null}
          <p className="text-sm opacity-80">Points are not awarded for saves, clicks, or unverified purchases.</p>
          {returnUrl ? (
            <a className="btn btn-primary" href={returnUrl} data-testid="return-to-eyespy">
              Return to EyeSpySavvy trip
            </a>
          ) : (
            <p className="text-sm">
              Return from EyeSpySavvy using trip <span className="font-mono">{context.tripId}</span>.
            </p>
          )}
        </div>
      ) : null}
    </div>
  );
}
