import {
  BUYER_PATHS,
  PS5_DEMO_OPTIONS,
  VALUE_PREF_DEFAULTS,
  buildRecommendationCopy,
  lowestAskingDemo,
  rankPs5DemoOptions,
} from "./ps5ValueCompare";

function PrefToggle({ label, checked, onChange }) {
  return (
    <label className="sud-pref">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
}

function OptionCard({ row, highlight, badge }) {
  const total = row.demoAskingPrice + (row.shippingFeesDemo || 0);
  const trust = row.sellerTrustDemo;
  return (
    <article className={`sud-panel sud-ps5-card${highlight ? " is-pick" : ""}`}>
      <p className="sud-status">Demo data · asking price only</p>
      {badge ? <p className="sud-kicker">{badge}</p> : null}
      <h3>{row.title}</h3>
      <p>
        <strong>${row.demoAskingPrice.toFixed(2)}</strong> {row.currency} asking
        {row.shippingFeesDemo ? ` + $${row.shippingFeesDemo.toFixed(2)} demo shipping` : " · demo free shipping"}
        {" · "}
        <strong>${total.toFixed(2)}</strong> demo total
      </p>
      <p>{row.condition} · {row.format}</p>
      <p>
        {trust.label}: {trust.positivePercent}% positive (demo) · {trust.feedbackScore.toLocaleString()} demo feedback score
        {trust.topRated ? " · Top Rated (illustrative)" : ""}
      </p>
      <p className="sud-small">{trust.note}</p>
      <p>
        Warranty (demo): {row.benefitsDemo.warrantyMonths} mo
        {row.benefitsDemo.includesExtraController ? " · includes extra controller (demo)" : ""}
      </p>
    </article>
  );
}

export default function Ps5ValueComparisonStage({ state, dispatch }) {
  const pathId = state.buyerPath === "benefits" ? "benefits" : "savings";
  const path = BUYER_PATHS[pathId];
  const prefs = state.valuePrefs?.[pathId] || VALUE_PREF_DEFAULTS[pathId];
  const result = rankPs5DemoOptions(pathId, prefs);
  const copy = buildRecommendationCopy(result);
  const lowest = lowestAskingDemo();

  function setPath(next) {
    dispatch({ type: "buyer-path", path: next });
  }

  function setPref(key, value) {
    dispatch({ type: "value-pref", path: pathId, key, value });
  }

  return (
    <div className="sud-ps5">
      <p className="sud-banner">
        The savviest value is not always the lowest price. This station uses demonstration listings only — not live eBay inventory.
      </p>
      <div className="sud-actions sud-paths">
        {Object.values(BUYER_PATHS).map((item) => (
          <button
            key={item.id}
            type="button"
            className={`btn ${pathId === item.id ? "btn-primary" : "btn-ghost"}`}
            aria-pressed={pathId === item.id}
            onClick={() => setPath(item.id)}
          >
            {item.title}
          </button>
        ))}
      </div>
      <p><strong>{path.title}.</strong> {path.subtitle}</p>
      <p className="sud-kicker">Adjust preferences (demo)</p>
      <div className="sud-prefs">
        {pathId === "savings"
          ? (
            <>
              <PrefToggle label="Strict budget" checked={prefs.strictBudget} onChange={(v) => setPref("strictBudget", v)} />
              <PrefToggle label="Prioritize lower shipping & fees" checked={prefs.prioritizeShipping} onChange={(v) => setPref("prioritizeShipping", v)} />
              <PrefToggle label="Avoid risky sellers (demo trust)" checked={prefs.avoidRiskySellers} onChange={(v) => setPref("avoidRiskySellers", v)} />
              <PrefToggle label="Minimize extra fees" checked={prefs.minimizeFees} onChange={(v) => setPref("minimizeFees", v)} />
            </>
          )
          : (
            <>
              <PrefToggle label="Prioritize warranty & support" checked={prefs.prioritizeWarranty} onChange={(v) => setPref("prioritizeWarranty", v)} />
              <PrefToggle label="Prioritize durability (demo scores)" checked={prefs.prioritizeDurability} onChange={(v) => setPref("prioritizeDurability", v)} />
              <PrefToggle label="Value bundled accessories" checked={prefs.includeAccessories} onChange={(v) => setPref("includeAccessories", v)} />
              <PrefToggle label="Favor lower lifetime cost when benefits align" checked={prefs.lowLifetimeCost} onChange={(v) => setPref("lowLifetimeCost", v)} />
            </>
          )}
      </div>

      <div className="sud-grid">
        <OptionCard row={lowest} badge="Lowest demo asking price" />
        <OptionCard row={result.recommended} highlight badge="Savvy recommends (demo)" />
      </div>

      <div className="sud-grid">
        {PS5_DEMO_OPTIONS.filter((o) => o.id !== lowest.id && o.id !== result.recommended.id).map((row) => (
          <OptionCard key={row.id} row={row} />
        ))}
      </div>

      <article className="sud-review">
        <h3>Why Savvy recommends this option (demo)</h3>
        <p><strong>{copy.headline}</strong></p>
        <p>{copy.why}</p>
        {copy.tradeoffs.map((line) => <p key={line}>{line}</p>)}
        {copy.evidenceNotes.map((line) => <p key={line} className="sud-small">{line}</p>)}
      </article>

      <p className="sud-meta">
        Connected vision: Final10 (marketplace evidence), Savvy Trust (seller signals), Savvy Points (illustrative rewards), plus future industries such as EyeSpySavvy, BiteSavvy, and AI-Go — one Savvy balance across the universe.
      </p>
      <button type="button" className="btn btn-primary" onClick={() => dispatch({ type: "value-compared" })}>
        I compared demo options for my priorities
      </button>
    </div>
  );
}