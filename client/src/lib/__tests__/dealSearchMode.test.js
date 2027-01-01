import {
  DEFAULT_DEAL_SEARCH_MODE,
  readPersistedSearchMode,
  writePersistedSearchMode,
  listingModeForSearchMode,
  DEAL_SEARCH_MODES,
  skipQuestionsSearchMode,
  freshHuntSearchMode,
} from '../dealSearchMode';

describe('dealSearchMode launch defaults', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  test('defaults to Best Move for fresh hunts and skip questions', () => {
    expect(DEFAULT_DEAL_SEARCH_MODE).toBe('best_move');
    expect(readPersistedSearchMode()).toBe('best_move');
    expect(skipQuestionsSearchMode()).toBe('best_move');
    expect(freshHuntSearchMode()).toBe('best_move');
  });

  test('preserves an explicit manual mode selection', () => {
    writePersistedSearchMode('auction');
    expect(readPersistedSearchMode()).toBe('auction');
    expect(skipQuestionsSearchMode()).toBe('auction');
    writePersistedSearchMode('buy_now');
    expect(freshHuntSearchMode()).toBe('buy_now');
  });

  test('maps modes to eBay listing filters', () => {
    expect(listingModeForSearchMode('buy_now')).toBe('buy_now');
    expect(listingModeForSearchMode('auction')).toBe('auction');
    expect(listingModeForSearchMode('best_move')).toBe('mixed');
    expect(listingModeForSearchMode('all')).toBe('mixed');
  });

  test('includes all listings alongside auctions and buy it now', () => {
    expect(DEAL_SEARCH_MODES).toContain('all');
  });

  test('keeps Best Move in allowed modes', () => {
    expect(DEAL_SEARCH_MODES).toContain('best_move');
  });
});
