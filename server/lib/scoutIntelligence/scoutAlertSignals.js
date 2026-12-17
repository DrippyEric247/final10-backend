/**
 * Alert signal helpers for coupon/resell/Best Move deltas (deduped, no spam).
 */

const SIGNAL_KINDS = Object.freeze([
  'coupon_new',
  'coupon_expiring',
  'price_drop',
  'resell_profit_improved',
  'best_move_changed',
  'market_evidence_verified',
]);

function dedupeKey(userId, listingId, kind) {
  return `${userId}:${listingId}:${kind}`;
}

/**
 * @param {object} prior prior snapshot { acquisitionTotal, netProfit, bestMoveKind, evidenceConfidence }
 * @param {object} next next snapshot
 */
function detectIntelligenceAlertSignals(prior, next) {
  const signals = [];
  if (!next) return signals;

  const prevAcq = Number(prior?.acquisitionTotal);
  const nextAcq = Number(next?.acquisitionTotal);
  if (Number.isFinite(prevAcq) && Number.isFinite(nextAcq) && nextAcq < prevAcq - 1) {
    const saved = Math.round(prevAcq - nextAcq);
    signals.push({
      kind: prior?.couponCode !== next?.couponCode ? 'coupon_new' : 'price_drop',
      title: 'Acquisition cost improved',
      body: `A new coupon has reduced this item's acquisition cost by $${saved}. Review your updated resale opportunity.`,
      deltaAcquisition: saved,
    });
  }

  if (prior?.couponExpiresAt && next?.couponExpiresAt) {
    const exp = new Date(next.couponExpiresAt).getTime();
    const hours = (exp - Date.now()) / (3600 * 1000);
    if (hours > 0 && hours <= 48) {
      signals.push({
        kind: 'coupon_expiring',
        title: 'Coupon expiring soon',
        body: 'A tracked coupon expires within 48 hours.',
      });
    }
  }

  const prevProfit = Number(prior?.netProfit);
  const nextProfit = Number(next?.netProfit);
  if (Number.isFinite(nextProfit) && nextProfit - (prevProfit || 0) >= 25) {
    signals.push({
      kind: 'resell_profit_improved',
      title: 'Resale outlook improved',
      body: 'Updated market evidence improved the estimated resale profit.',
      deltaProfit: Math.round(nextProfit - (prevProfit || 0)),
    });
  }

  if (prior?.bestMoveKind && next?.bestMoveKind && prior.bestMoveKind !== next.bestMoveKind) {
    signals.push({
      kind: 'best_move_changed',
      title: 'Best Move updated',
      body: 'Savvy Scout refreshed your Best Move recommendations.',
    });
  }

  if ((prior?.evidenceConfidence || 0) < 0.65 && (next?.evidenceConfidence || 0) >= 0.65) {
    signals.push({
      kind: 'market_evidence_verified',
      title: 'Stronger market evidence',
      body: 'New verified market evidence is available for this product.',
    });
  }

  return signals;
}

module.exports = {
  SIGNAL_KINDS,
  dedupeKey,
  detectIntelligenceAlertSignals,
};