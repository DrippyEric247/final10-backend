import React from 'react';
import { BEST_MOVE_BETA_COPY } from '@savvy/core/intelligence';

export default function BestMoveBetaBanner({ className = '' }) {
  return (
    <div
      className={`rounded-xl border border-violet-400/35 bg-violet-950/40 px-4 py-3 mb-4 ${className}`.trim()}
      role="note"
    >
      <div className="flex flex-wrap items-center gap-2 mb-1.5">
        <h3 className="text-lg sm:text-xl font-black text-white uppercase tracking-tight m-0">
          {BEST_MOVE_BETA_COPY.title}
        </h3>
        <span className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-black tracking-wider uppercase bg-amber-400 text-black border border-amber-200/80">
          {BEST_MOVE_BETA_COPY.badge}
        </span>
      </div>
      <p className="text-sm text-violet-100/95 leading-relaxed m-0">{BEST_MOVE_BETA_COPY.disclaimer}</p>
    </div>
  );
}