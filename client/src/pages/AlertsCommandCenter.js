import React, { useEffect, useState } from "react";
import { getAlerts, toggleAlert, deleteAlert, markNotificationsRead, updateProjectAlert } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { SAVVY_ALERT_EVENT } from "../lib/savvyAlerts";
import ProjectAlertsPanel from "../components/projectAlerts/ProjectAlertsPanel";
import SmartAlertCreationWizard from "../components/alerts/SmartAlertCreationWizard";
import SavvyAlertForm from "../components/alerts/SavvyAlertForm";
import { moneyLabel, monitoringStatus, preferenceById, preferenceFromAlert } from "../lib/savvyAlertHunt";
import LoadingState from "../components/ui/states/LoadingState";
import ErrorState from "../components/ui/states/ErrorState";
import EmptyState from "../components/ui/states/EmptyState";
import "../styles/AlertsCommandCenter.css";
import ScoutDealDiscoveryResults from "../components/scoutCards/ScoutDealDiscoveryResults";
import { alertAuctionToListing } from "../lib/listingToDealIntelligence";
import "../components/scoutCards/scoutCards.css";

const name = (alert) => (alert?.keywords?.length ? alert.keywords.join(" ") : alert?.name || "Alert");

export default function AlertsCommandCenter() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(null);
  const [createMode, setCreateMode] = useState("");
  const [editingAlert, setEditingAlert] = useState(null);
  const [actionError, setActionError] = useState("");

  const load = async () => {
    try {
      setLoading(true);
      setLoadError(null);
      setItems(await getAlerts());
    } catch (error) {
      setLoadError(error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { void load(); }, []);
  useEffect(() => {
    if (!user) return;
    markNotificationsRead("alert_match").catch(() => {});
  }, [user]);
  useEffect(() => {
    const onClientReset = () => void load();
    window.addEventListener("f10:dev-alerts-client-reset", onClientReset);
    return () => window.removeEventListener("f10:dev-alerts-client-reset", onClientReset);
  }, []);
  useEffect(() => {
    const onCreated = () => { void load(); };
    window.addEventListener(SAVVY_ALERT_EVENT, onCreated);
    return () => window.removeEventListener(SAVVY_ALERT_EVENT, onCreated);
  }, []);

  const onToggle = async (id) => {
    setActionError("");
    try {
      await toggleAlert(id);
      await load();
    } catch (error) {
      setActionError(error?.response?.data?.message || error?.message || "Could not update monitoring.");
    }
  };
  const onDelete = async (id) => {
    setActionError("");
    try {
      await deleteAlert(id);
      if (editingAlert?._id === id) setEditingAlert(null);
      await load();
    } catch (error) {
      setActionError(error?.response?.data?.message || error?.message || "Could not delete that alert.");
    }
  };

  const setProjectMonitoring = async (project, active) => {
    const ids = (project.items || []).map((item) => item.linkedAlertId).filter(Boolean);
    for (const id of ids) {
      const row = items.find((alert) => String(alert._id) === String(id));
      if (row && Boolean(row.isActive) !== active) await toggleAlert(id);
    }
    await updateProjectAlert(project._id, { status: active ? "watching" : "completed" });
    await load();
  };

  const startEdit = (alert) => {
    setCreateMode("alert");
    setEditingAlert(alert);
  };

  return (
    <div className="min-h-screen alerts-cc-bg text-white">
      <div className="max-w-3xl mx-auto px-4 py-10 pb-20">
        <header className="savvy-alert">
          <p className="savvy-alert__kicker">The Savvy Hunt</p>
          <h1>Let Savvy Hunt For You</h1>
          <p className="savvy-alert__lead">Set your target. Savvy Scout handles the hunt.</p>
          <label className="savvy-alert__create">
            <span>Create</span>
            <select
              value={createMode}
              onChange={(event) => {
                setCreateMode(event.target.value);
                if (event.target.value !== "alert") setEditingAlert(null);
              }}
            >
              <option value="">Choose one</option>
              <option value="alert">Create an Alert</option>
              <option value="project">Create a Project Alert</option>
            </select>
          </label>
        </header>

        {createMode === "alert" ? (
          <section className="savvy-alert__card" aria-label="Create an alert">
            <SavvyAlertForm
              editingAlert={editingAlert}
              onDoneEdit={() => setEditingAlert(null)}
              onCreated={load}
              activeAlertCount={items.filter((alert) => alert.isActive).length}
            />
          </section>
        ) : null}

        {createMode === "project" ? (
          <ProjectAlertsPanel section="create" onAlertsMayHaveChanged={load} />
        ) : null}

        <section className="savvy-alert__list" id="active-alerts">
          <h2>My Active Alerts</h2>
          {actionError ? <p className="savvy-alert__error" role="alert">{actionError}</p> : null}
          {loading ? <LoadingState variant="inline" label="Loading your alerts…" className="text-left items-stretch" /> : null}
          {!loading && loadError ? (
            <ErrorState
              title="Couldn't load alerts"
              description="Check your connection and try again."
              error={loadError}
              onRetry={() => void load()}
              retryLabel="Retry"
              className="text-left items-stretch"
            />
          ) : null}
          {!loading && !loadError && items.length === 0 ? (
            <EmptyState
              title="No alerts yet"
              description="Create an alert and Savvy Scout will watch for a match."
              className="text-left items-stretch"
            />
          ) : null}
          {!loading && !loadError ? items.map((alert) => {
            const pref = preferenceById(preferenceFromAlert(alert));
            const matches = (alert.matches || [])
              .map((match, index) => {
                const listing = alertAuctionToListing(match.auction);
                if (!listing) return null;
                return { key: String(listing.id || listing.itemId || index), item: listing };
              })
              .filter(Boolean)
              .slice(-6);
            return (
              <article key={alert._id} className="savvy-alert__row">
                <div>
                  <h3>{name(alert)}</h3>
                  <p>Budget {moneyLabel(alert.minPrice)} to {moneyLabel(alert.maxPrice)}</p>
                  <p>Search: {pref.label}</p>
                  <p>Monitoring: {monitoringStatus(alert)}</p>
                  {alert.speedLabel ? <p>Scan speed: {alert.speedLabel}</p> : null}
                </div>
                <div className="savvy-alert__row-actions">
                  <button type="button" onClick={() => startEdit(alert)}>Edit</button>
                  <button type="button" onClick={() => onToggle(alert._id)}>{alert.isActive ? "Pause" : "Resume"}</button>
                  <button type="button" onClick={() => onDelete(alert._id)}>Delete</button>
                </div>
                {matches.length ? (
                  <div className="savvy-alert__matches">
                    <h4>Discovered opportunities</h4>
                    <ScoutDealDiscoveryResults entries={matches} />
                  </div>
                ) : null}
              </article>
            );
          }) : null}
        </section>

        <section className="savvy-alert__list">
          <h2>My Project Alerts</h2>
          <ProjectAlertsPanel
            section="list"
            hideHeader
            onAlertsMayHaveChanged={load}
            onMonitoringChange={setProjectMonitoring}
          />
        </section>

        <details className="savvy-alert__advanced">
          <summary>Advanced alert options</summary>
          <SmartAlertCreationWizard
            onCreated={load}
            activeAlertCount={items.filter((alert) => alert.isActive).length}
            editingAlert={editingAlert}
            onDoneEdit={() => setEditingAlert(null)}
          />
        </details>
      </div>
    </div>
  );
}
