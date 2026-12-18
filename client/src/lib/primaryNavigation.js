/**
 * Final10 primary navigation — "Final10 finds the deal for you… or you find it."
 * Step 1: Alerts · Step 2: Quick Snipes · Step 3: Auctions
 */

export const DEAL_PHILOSOPHY_TAGLINE =
  'Final10 either finds the deal for you… or you find it.';

export const DEAL_PHILOSOPHY_LANES = Object.freeze({
  alerts: {
    key: 'alerts',
    step: 1,
    philosophy: 'Final10 Finds It For You',
    helperText:
      'Set your target. Savvy Scout watches the market 24/7 so you don\'t have to.',
  },
  quickSnipes: {
    key: 'quickSnipes',
    step: 2,
    philosophy: 'You Find It Yourself',
    helperText:
      'Browse live eBay listings first — buyer protection and seller signals stay on every card. Best Move (Beta) is optional while Savvy Scout market intelligence develops.',
  },
  auctions: {
    key: 'auctions',
    step: 3,
    philosophy: 'Traditional auction hunting',
    helperText: 'Master the final minutes. Win where competition is lowest.',
  },
  lifeOptimizer: {
    key: 'lifeOptimizer',
    step: 4,
    philosophy: 'Stay Savvy. Stay Smart.',
    helperText:
      'AI optimizes purchases, subscriptions, and daily decisions so you keep more Savvy.',
  },
});

export const PRIMARY_NAV_PROGRESSION = [
  DEAL_PHILOSOPHY_LANES.alerts,
  DEAL_PHILOSOPHY_LANES.quickSnipes,
  DEAL_PHILOSOPHY_LANES.auctions,
  DEAL_PHILOSOPHY_LANES.lifeOptimizer,
];

/** Default discovery entry after onboarding — active hunt lane. */
export const DEFAULT_DISCOVERY_PATH = '/local-deals';

/** Passive discovery entry — let Final10 watch for you. */
export const PASSIVE_DISCOVERY_PATH = '/alerts';

/** Stable keys for nav items — used for mobile pinned layout and tests. */
export const NAV_ITEM_KEYS = Object.freeze({
  home: 'home',
  alerts: 'alerts',
  quickSnipes: 'quickSnipes',
  auctions: 'auctions',
  lifeOptimizer: 'lifeOptimizer',
  profile: 'profile',
});

export const PROFILE_NAV_PATH = '/profile';
