import React from "react";

export default function PowerBar({
  minLabel = "1.00x",
  maxLabel = "3.00x",
  fillPercent = 0,
  multiplierLabel = "1.00x",
  valueMin = 1,
  valueMax = 3,
  valueNow = 1,
  valueText = "",
  exceedsCap = false,
  showNearCompleteGlow = false,
  gainText = "",
  levelUpText = "",
  className = "",
}) {
  const pct = Math.max(0, Math.min(1, Number(fillPercent) || 0));
  const edgeLeft = `${Math.round(pct * 100)}%`;
  const a11yText = valueText || multiplierLabel;
  return (
    <div
      className={`f10-powerbar ${showNearCompleteGlow ? "f10-powerbar--near" : ""} ${
        exceedsCap ? "f10-powerbar--boosted" : ""
      } ${className}`}
    >
      <div className="f10-powerbar-row">
        <div className="f10-powerbar-tier f10-powerbar-tier--left">{minLabel}</div>
        <div className="f10-powerbar-middle">
          <div className="f10-powerbar-active-label" style={{ left: edgeLeft }} aria-hidden="true">
            {multiplierLabel}
          </div>
          <div
            className="f10-powerbar-track"
            role="progressbar"
            aria-valuemin={valueMin}
            aria-valuemax={valueMax}
            aria-valuenow={valueNow}
            aria-valuetext={a11yText}
            aria-label="Savvy Power Multiplier"
          >
            <div className="f10-powerbar-fill" style={{ width: edgeLeft }} />
            <div className="f10-powerbar-glint" />
          </div>
          {gainText ? <div className="f10-powerbar-gain">{gainText}</div> : null}
          {levelUpText ? <div className="f10-powerbar-levelup">{levelUpText}</div> : null}
        </div>
        <div className="f10-powerbar-tier f10-powerbar-tier--right" title={exceedsCap ? "Normal progression cap" : undefined}>
          {maxLabel}
          {exceedsCap ? <span className="f10-powerbar-cap-mark">+</span> : null}
        </div>
      </div>
    </div>
  );
}