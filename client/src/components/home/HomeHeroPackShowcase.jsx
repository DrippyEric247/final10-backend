import React from 'react';
import { Link } from 'react-router-dom';
import coinImage from '../../assets/savvy-points-coin.png';
import { useCardTilt, useInView } from '../scoutCards/useCardTilt';
import '../scoutCards/scoutCards.css';
import '../../styles/HomeHeroPackShowcase.css';

const QUICK_SNIPES_PATH = '/local-deals';

const PACKS = [
  { id: 'left', position: 'left' },
  { id: 'center', position: 'center' },
  { id: 'right', position: 'right' },
];

/** left %, delay s, duration s, size px — fixed so renders stay deterministic. */
const PARTICLES = [
  [8, 0, 7.5, 3], [16, 2.4, 9, 2], [24, 4.8, 8, 4], [31, 1.2, 10, 2],
  [39, 3.6, 7, 3], [46, 5.6, 9.5, 2], [54, 0.8, 8.5, 3], [61, 3, 10.5, 2],
  [68, 5, 7.8, 4], [75, 1.8, 9.2, 2], [83, 4.2, 8.2, 3], [91, 2.8, 10, 2],
];

function ShowcasePack({ position }) {
  const { ref, onPointerMove, onPointerLeave } = useCardTilt();
  return (
    <Link
      to={QUICK_SNIPES_PATH}
      className={`hps__pack hps__pack--${position}`}
      aria-label="Open Quick Snipes to discover and reveal live Savvy Deal Packs"
    >
      <span className="hps__float">
        <span
          ref={ref}
          className="hps__tilt"
          onPointerMove={onPointerMove}
          onPointerLeave={onPointerLeave}
        >
          <span className="hps__pack-art" aria-hidden>
            <span className="sdp-pack__seal hps__seal">
              <span className="sdp-pack__seal-text">SEALED</span>
            </span>
            <span className="sdp-pack__body hps__body">
              <span className="sdp-pack__foil" />
              <span className="hps__holo" />
              <span className="sdp-pack__shine hps__shine" />
              <span className="sdp-pack__emblem hps__emblem">
                <img src={coinImage} alt="" className="sdp-pack__coin" draggable="false" />
              </span>
              <span className="sdp-pack__brand">FINAL10</span>
              <span className="sdp-pack__label">Savvy Deal Pack</span>
            </span>
          </span>
        </span>
      </span>
    </Link>
  );
}

/** Decorative sealed-pack stage for the home hero. Packs link to Quick Snipes, where real packs open. */
export default function HomeHeroPackShowcase() {
  const [stageRef, inView] = useInView('80px');
  return (
    <div ref={stageRef} className={`hps ${inView ? 'is-in-view' : ''}`}>
      <div className="hps__atmosphere" aria-hidden>
        <span className="hps__spot hps__spot--purple" />
        <span className="hps__spot hps__spot--gold" />
        <span className="hps__spot hps__spot--white" />
        <span className="hps__haze" />
        <span className="hps__particles">
          {PARTICLES.map(([left, delay, duration, size], i) => (
            <span
              key={i}
              className="hps__particle"
              style={{
                left: `${left}%`,
                width: size,
                height: size,
                animationDelay: `${delay}s`,
                animationDuration: `${duration}s`,
              }}
            />
          ))}
        </span>
        <span className="hps__platform" />
      </div>
      <div className="hps__fan">
        {PACKS.map((p) => (
          <ShowcasePack key={p.id} position={p.position} />
        ))}
      </div>
    </div>
  );
}
