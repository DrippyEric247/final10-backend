import React, { useRef, useState } from "react";
import { RARITY_COLORS } from "@savvy/core/intelligence";
import coinImage from "../../assets/savvy-points-coin.png";
import { useInView } from "./useCardTilt";

const SWIPE_RATIO = 0.4;

function WrapperFace({ index }) {
  return (
    <span className="sdw__face">
      <span className="sdw__foil">
        <span className="sdw__sheen" />
        <span className="sdw__brand">
          <img src={coinImage} alt="" className="sdw__coin" draggable="false" />
          SAVVY
        </span>
        <span className="sdw__mark">?</span>
        <span className="sdw__label">Deal Card</span>
        <span className="sdw__cta">Tap to Unwrap</span>
        {index != null ? <span className="sdw__index">#{index + 1}</span> : null}
      </span>
    </span>
  );
}

/**
 * Individual foil sleeve over one Deal Card. The sleeve stays neutral until it tears; only then does the
 * burst take the colour of the card's own assessed rarity tier.
 */
export default function DealCardWrapper({ index, total, tier, tearing = false, onUnwrap }) {
  const [dragProgress, setDragProgress] = useState(0);
  const drag = useRef(null);
  const suppressClick = useRef(false);
  const colors = RARITY_COLORS[tier] || RARITY_COLORS.common;
  const [wrapRef, inView] = useInView("80px");

  const onPointerDown = (e) => {
    if (tearing || e.button !== 0) return;
    suppressClick.current = false;
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      width: e.currentTarget.getBoundingClientRect().width || 1,
      moved: false,
    };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (!drag.current) return;
    const dx = Math.abs(e.clientX - drag.current.x);
    const dy = Math.abs(e.clientY - drag.current.y);
    if (dy > dx && dy > 10) {
      drag.current = null;
      setDragProgress(0);
      return;
    }
    if (dx > 6) drag.current.moved = true;
    const p = Math.min(1, dx / drag.current.width);
    setDragProgress(p);
    if (p >= SWIPE_RATIO) {
      drag.current = null;
      setDragProgress(0);
      suppressClick.current = true;
      onUnwrap?.({ fromKeyboard: false });
    }
  };

  const endDrag = () => {
    if (drag.current?.moved) suppressClick.current = true;
    drag.current = null;
    setDragProgress(0);
  };

  const position = total > 1 ? ` ${index + 1} of ${total}` : "";
  return (
    <div
      ref={wrapRef}
      className={`sdw ${tearing ? "is-tearing" : ""} ${inView ? "is-in-view" : ""}`}
      style={tearing ? { "--sdw-glow": colors.glow, "--sdw-edge": colors.edge } : { "--sdw-drag": dragProgress }}
    >
      {tearing ? <span className="sdw__burst" aria-hidden /> : null}
      <span className="sdw__half sdw__half--left" aria-hidden>
        <WrapperFace index={index} />
      </span>
      <span className="sdw__half sdw__half--right" aria-hidden>
        <WrapperFace index={index} />
      </span>
      <button
        type="button"
        className="sdw__hit"
        tabIndex={tearing ? -1 : undefined}
        aria-disabled={tearing}
        aria-label={`Unwrap Deal Card${position}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onClick={(e) => {
          if (tearing) return;
          if (suppressClick.current && e.detail !== 0) {
            suppressClick.current = false;
            return;
          }
          onUnwrap?.({ fromKeyboard: e.detail === 0 });
        }}
      />
    </div>
  );
}
