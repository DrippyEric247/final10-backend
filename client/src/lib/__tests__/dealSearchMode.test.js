import {
  DEFAULT_DEAL_SEARCH_MODE,
  readPersistedSearchMode,
  writePersistedSearchMode,
  listingModeForSearchMode,
  DEAL_SEARCH_MODES,
  skipQuestionsSearchMode,
  freshHuntSearchMode,
  isManualSearchMode,
  listingFormatBadge,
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

  test('fresh hunts, skip, and reset ignore a stored manual mode', () => {
    writePersistedSearchMode('auction');
    expect(readPersistedSearchMode()).toBe('auction');
    expect(skipQuestionsSearchMode()).toBe('best_move');
    expect(freshHuntSearchMode()).toBe('best_move');
    writePersistedSearchMode('buy_now');
    expect(freshHuntSearchMode()).toBe('best_move');
    expect(skipQuestionsSearchMode()).toBe('best_move');
  });

  test('keeps an explicit manual override available for advanced filters', () => {
    writePersistedSearchMode('auction');
    expect(readPersistedSearchMode()).toBe('auction');
    expect(isManualSearchMode('auction')).toBe(true);
    expect(isManualSearchMode('buy_now')).toBe(true);
    expect(isManualSearchMode('all')).toBe(true);
    expect(isManualSearchMode('best_move')).toBe(false);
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

  test('labels listing format without treating auction bids as buy-now totals', () => {
    expect(listingFormatBadge({ isAuction: true })).toBe('Auction');
    expect(listingFormatBadge({ isBuyNow: true })).toBe('Buy It Now');
    expect(listingFormatBadge({ isAuction: true, isBuyNow: true })).toBe('Auction + Buy It Now');
    expect(listingFormatBadge({ hasBothOptions: true, isAuction: true })).toBe('Auction + Buy It Now');
  });
});
