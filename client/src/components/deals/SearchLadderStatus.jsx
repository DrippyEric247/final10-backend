import React from 'react';
import SavvyAlertButton from '../alerts/SavvyAlertButton';

export default function SearchLadderStatus({
  explanation,
  query = '',
  showDealAlert = false,
}) {
  if (!explanation) return null;
  return (
    <section
      className="qscc-search-ladder rounded-2xl border border-cyan-400/30 bg-slate-950/60 px-4 py-4 sm:px-5"
      aria-label="Search ladder status"
    >
      <p className="text-[11px] font-black tracking-[0.16em] uppercase text-cyan-200 m-0">
        Best Move (Beta)
      </p>
      <h3 className="text-lg sm:text-xl font-black text-white mt-1 mb-2">
        Stage reached: {explanation.stageLabel}
      </h3>
      <p className="text-sm text-slate-200 leading-relaxed m-0">{explanation.why}</p>
      <p className="text-sm text-slate-300 leading-relaxed mt-2 mb-0">{explanation.coverage}</p>
      {explanation.packSummary ? (
        <p className="text-sm text-slate-300 leading-relaxed mt-2 mb-0">{explanation.packSummary}</p>
      ) : null}
      <p className="text-xs text-slate-400 leading-relaxed mt-2 mb-0">{explanation.honesty}</p>
      {showDealAlert && query ? (
        <div className="mt-3">
          <SavvyAlertButton
            label="Create a Deal Alert"
            payload={{ query, keywords: [query], name: query }}
          />
        </div>
      ) : null}
    </section>
  );
}
