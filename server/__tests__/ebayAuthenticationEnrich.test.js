const { enrichAuthenticationFromItemDetail } = require('../services/ebayAuthenticationEnrich');

jest.mock('../services/ebayBrowseClient', () => ({
  ebayBrowseGet: jest.fn(),
}));

const { ebayBrowseGet } = require('../services/ebayBrowseClient');

describe('ebayAuthenticationEnrich', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('upgrades listing when getItem returns authenticityGuarantee', async () => {
    ebayBrowseGet.mockResolvedValueOnce({
      itemId: 'v1|1|0',
      qualifiedPrograms: ['AUTHENTICITY_GUARANTEE'],
      authenticityGuarantee: { description: 'eligible' },
    });
    const items = [
      {
        itemId: 'v1|1|0',
        title: 'Air Jordan 4',
        authenticityGuaranteeStatus: 'unknown',
        authenticationStatus: 'NOT_CONFIRMED',
      },
    ];
    const stats = await enrichAuthenticationFromItemDetail(items, { max: 2, delayMs: 0 });
    expect(stats.upgraded).toBe(1);
    expect(items[0].authenticationStatus).toBe('CONFIRMED_ELIGIBLE');
  });

  test('respects max cap', async () => {
    ebayBrowseGet.mockResolvedValue({ itemId: 'x', qualifiedPrograms: [] });
    const items = [
      { itemId: 'a', authenticityGuaranteeStatus: 'unknown' },
      { itemId: 'b', authenticityGuaranteeStatus: 'unknown' },
      { itemId: 'c', authenticityGuaranteeStatus: 'unknown' },
    ];
    const stats = await enrichAuthenticationFromItemDetail(items, { max: 1, delayMs: 0 });
    expect(stats.attempted).toBe(1);
    expect(ebayBrowseGet).toHaveBeenCalledTimes(1);
  });
});