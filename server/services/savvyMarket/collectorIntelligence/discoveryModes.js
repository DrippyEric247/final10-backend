/**
 * Discovery modes keep their own evidence rules.
 * An empty mode returns no cheap substitutes.
 */

const { UNDERVALUE_GAP, MAX_EXPLORATION } = require('./constants');

function modePredicate(mode) {
  if (mode === 'trending_collector_hunts') {
    return (item) =>
      item.recommendation !== 'held_back' &&
      item.demand.interest.trend === 'rising' &&
      item.demand.hasVerifiedCollectorDemand;
  }
  if (mode === 'undervalued_collectibles') {
    return (item) =>
      (item.recommendation === 'best_move' || item.recommendation === 'candidate') &&
      item.comparableSales.available &&
      item.valueGap != null &&
      item.valueGap >= UNDERVALUE_GAP &&
      item.sellerTrust.safeToRecommend;
  }
  if (mode === 'low_competition_auctions') {
    return (item) => item.lowCompetition && item.recommendation !== 'held_back';
  }
  if (mode === 'emerging_collector_markets') {
    return (item) =>
      item.identity.specificity === 'exact' &&
      item.recommendation === 'watch' &&
      !item.comparableSales.available &&
      item.demand.hasVerifiedCollectorDemand &&
      (item.demand.interest.trend === 'rising' || item.demand.discussionCount > 0) &&
      item.confidence !== 'high';
  }
  return (item) => item.recommendation !== 'held_back';
}

function preferenceMatch(item, preferences) {
  const categories = (preferences?.categories || []).map((value) => String(value).toLowerCase());
  const brands = (preferences?.brands || []).map((value) => String(value).toLowerCase());
  if (!categories.length && !brands.length) return false;
  const categoryOk = !categories.length || categories.includes(String(item.identity.category || '').toLowerCase());
  const brandOk =
    !brands.length ||
    brands.includes(String(item.identity.brand || '').toLowerCase()) ||
    brands.some((brand) => String(item.identity.canonicalName || '').toLowerCase().includes(brand));
  return categoryOk && brandOk;
}

function applyDiscoveryMode(ranked, { mode = 'personalized_collector_finds', preferences } = {}) {
  const predicate = modePredicate(mode);
  const fitting = ranked.filter(predicate);
  const hasPreferences = Boolean(preferences?.categories?.length || preferences?.brands?.length);
  const matching = hasPreferences ? fitting.filter((item) => preferenceMatch(item, preferences)) : fitting;
  const outside = hasPreferences ? fitting.filter((item) => !preferenceMatch(item, preferences)) : [];
  const explorationBudget = mode === 'personalized_collector_finds' ? MAX_EXPLORATION : 1;
  const exploration = outside
    .filter((item) => item.recommendation === 'best_move' || item.recommendation === 'watch' || item.recommendation === 'candidate')
    .filter((item) => item.confidence === 'high' || item.confidence === 'medium')
    .slice(0, hasPreferences ? explorationBudget : 0)
    .map((item) => ({ ...item, outsideStatedInterests: true }));

  const primary = matching.map((item) => ({ ...item, outsideStatedInterests: false }));
  const recommendations = [...primary, ...exploration];
  return {
    mode,
    recommendations,
    heldBack: ranked.filter((item) => item.recommendation === 'held_back'),
    fallback:
      recommendations.length === 0
        ? {
            applied: 'no_substitution',
            reason: 'No listing met this discovery mode. Unrelated low-priced inventory was not added.',
          }
        : null,
  };
}

module.exports = {
  applyDiscoveryMode,
  preferenceMatch,
  modePredicate,
};
