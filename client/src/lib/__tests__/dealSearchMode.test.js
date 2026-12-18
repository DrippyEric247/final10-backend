import {
  DEFAULT_DEAL_SEARCH_MODE,
  readPersistedSearchMode,
  listingModeForSearchMode,
  DEAL_SEARCH_MODES,
} from '../dealSearchMode';

describe('dealSearchMode launch defaults', () => {
  test('defaults to live Buy It Now discovery', () => {
    expect(DEFAULT_DEAL_SEARCH_MODE).toBe('buy_now');
    expect(readPersistedSearchMode()).toBe('buy_now');
  });

  test('maps modes to eBay listing filters', () => {
    expect(listingModeForSearchMode('buy_now')).toBe('buy_now');
    expect(listingModeForSearchMode('auction')).toBe('auction');
    expect(listingModeForSearchMode('best_move')).toBe('mixed');
  });

  test('keeps experimental best move in allowed modes', () => {
    expect(DEAL_SEARCH_MODES).toContain('best_move');
  });
});