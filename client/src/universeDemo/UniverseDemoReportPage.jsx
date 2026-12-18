import { useEffect, useState } from "react";
import { buildApiUrl } from "../lib/runtimeApi";

export default function UniverseDemoReportPage() {
  const [report, setReport] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    const token = window.localStorage.getItem("f10_token");
    fetch(buildApiUrl("/universe-demo/report"), {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
      .then(async (res) => {
        if (!res.ok) throw new Error(res.status === 403 ? "Admin access is required." : "The report could not be loaded.");
        return res.json();
      })
      .then((body) => {
        if (!cancelled) setReport(body);
      })
      .catch((err) => {
        if (!cancelled) setError(err.message || "The report could not be loaded.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <p>Loading demo engagement…</p>;
  if (error) return <p role="alert">{error}</p>;
  if (!report || report.started === 0) return <p>No demo events have been received by this server process yet.</p>;

  return (
    <section>
      <h1>Savvy Universe demo engagement</h1>
      <p>{report.note}</p>
      <p>Starts: {report.started}. Completions: {report.completed}. Completion rate: {report.completionRate ?? "n/a"}.</p>
      <p>Help requests: {report.helpRequests}. Walkthrough opens: {report.videosOpened}. Rewards visits: {report.rewardsVisits}.</p>
      <table>
        <thead>
          <tr><th>Step</th><th>Viewed</th><th>Completed</th><th>Drop-off</th></tr>
        </thead>
        <tbody>
          {report.steps.map((step) => (
            <tr key={step.stepId}>
              <td>{step.stepId}</td>
              <td>{step.viewed}</td>
              <td>{step.completed}</td>
              <td>{step.dropOff}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>Application interactions</h2>
      {report.appInteractions.length === 0 ? <p>None yet.</p> : (
        <ul>{report.appInteractions.map((item) => <li key={item.appId}>{item.appId}: {item.count}</li>)}</ul>
      )}
    </section>
  );
}
