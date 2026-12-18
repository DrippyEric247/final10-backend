import { mergeListingPages } from '../listingPages';

const key = (item) => String(item.itemId || '');

describe('listing page merge', () => {
  test('appends the next page and drops duplicate ids', () => {
    const first = [{ itemId: 'a' }, { itemId: 'b' }];
    const next = [{ itemId: 'b' }, { itemId: 'c' }, { itemId: '' }];
    expect(mergeListingPages(first, next, key)).toEqual([
      { itemId: 'a' },
      { itemId: 'b' },
      { itemId: 'c' },
    ]);
  });
});
