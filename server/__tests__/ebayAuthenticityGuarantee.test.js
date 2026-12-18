const {
  resolveAuthenticityGuarantee,
  publicAuthenticityFields,
  stampUnknownAuthenticity,
  applyItemDetailAuthenticity,
} = require('../services/ebayAuthenticityGuarantee');
const { normalizeEbayItemSummary, toLegacyAuctionShape } = require('../services/ebayListingNormalizer');
const { slimListingPayload } = require('../lib/ebayBetaLimits');
const { buildMockBrowseResponse } = require('../services/ebayMockBrowseService');

function summary(overrides = {}) {
  return {
    itemId: 'v1|100|0',
    title: 'Rolex Submariner',
    price: { value: '4200', currency: 'USD' },
    buyingOptions: ['FIXED_PRICE'],
    bidCount: 0,
    itemEndDate: new Date(Date.now() + 3 * 60 * 60 * 1000).toISOString(),
    seller: { username: 'watch_seller' },
    ...overrides,
  };
}

describe('eBay Authenticity Guarantee resolution', () => {
  test('search summary with AUTHENTICITY_GUARANTEE is eligible and preserves the program list', () => {
    const raw = summary({
      qualifiedPrograms: ['EBAY_PLUS', 'AUTHENTICITY_GUARANTEE'],
    });
    const resolved = resolveAuthenticityGuarantee(raw);
    const normalized = normalizeEbayItemSummary(raw);
    const slim = slimListingPayload(normalized);

    expect(resolved.authenticityGuaranteeStatus).toBe('eligible');
    expect(normalized.qualifiedPrograms).toEqual(['EBAY_PLUS', 'AUTHENTICITY_GUARANTEE']);
    expect(normalized.authenticityGuaranteeStatus).toBe('eligible');
    expect(slim.qualifiedPrograms).toEqual(['EBAY_PLUS', 'AUTHENTICITY_GUARANTEE']);
    expect(slim.authenticityGuaranteeStatus).toBe('eligible');
    expect(toLegacyAuctionShape(normalized).authenticityGuaranteeStatus).toBe('eligible');
  });

  test('other programs are not indicated for Authenticity Guarantee', () => {
    const cases = [
      ['AUTHENTICITY_VERIFICATION'],
      ['EBAY_PLUS'],
      ['AUTHENTICITY_VERIFICATION', 'EBAY_PLUS'],
    ];
    for (const qualifiedPrograms of cases) {
      const normalized = normalizeEbayItemSummary(summary({ qualifiedPrograms }));
      expect(normalized.authenticityGuaranteeStatus).toBe('ineligible');
      expect(normalized.qualifiedPrograms).toEqual(qualifiedPrograms);
    }
  });

  test('missing, empty, and malformed program fields stay unknown', () => {
    expect(normalizeEbayItemSummary(summary()).authenticityGuaranteeStatus).toBe('unknown');
    expect(normalizeEbayItemSummary(summary()).qualifiedPrograms).toBeNull();
    expect(
      normalizeEbayItemSummary(summary({ qualifiedPrograms: [] })).authenticityGuaranteeStatus
    ).toBe('unknown');
    expect(
      normalizeEbayItemSummary(summary({ qualifiedPrograms: 'AUTHENTICITY_GUARANTEE' }))
        .authenticityGuaranteeStatus
    ).toBe('unknown');
    expect(
      normalizeEbayItemSummary(
        summary({ title: 'Authenticity Guarantee sneakers', qualifiedPrograms: undefined })
      ).authenticityGuaranteeStatus
    ).toBe('unknown');
  });

  test('grouped search summaries stay unknown without item-level confirmation', () => {
    const grouped = summary({
      qualifiedPrograms: ['AUTHENTICITY_GUARANTEE'],
      itemGroupType: 'SELLER_DEFINED_VARIATIONS',
      itemGroupHref: 'https://api.ebay.com/buy/browse/v1/item_group/abc',
    });
    const normalized = normalizeEbayItemSummary(grouped);
    expect(normalized.authenticityGuaranteeStatus).toBe('unknown');
    expect(normalized.qualifiedPrograms).toEqual(['AUTHENTICITY_GUARANTEE']);
    expect(slimListingPayload(normalized).authenticityGuaranteeStatus).toBe('unknown');
  });

  test('item-detail authenticityGuarantee object confirms the specific listing', () => {
    const raw = summary({
      itemGroupType: 'SELLER_DEFINED_VARIATIONS',
      itemGroupHref: 'https://api.ebay.com/buy/browse/v1/item_group/abc',
      qualifiedPrograms: ['AUTHENTICITY_GUARANTEE'],
      authenticityGuarantee: {
        description: 'This item is covered by eBay Authenticity Guarantee.',
        termsWebUrl: 'https://pages.ebay.com/authenticity-guarantee/',
      },
    });

    const normalized = normalizeEbayItemSummary(raw, { itemLevel: true });
    expect(normalized.authenticityGuaranteeStatus).toBe('eligible');

    const detail = applyItemDetailAuthenticity({ id: raw.itemId, title: raw.title }, raw);
    expect(detail.authenticityGuaranteeStatus).toBe('eligible');
    expect(detail.qualifiedPrograms).toEqual(['AUTHENTICITY_GUARANTEE']);
    expect(detail.title).toBe(raw.title);
  });

  test('item-detail qualifiedPrograms is listing-level even when group markers are present', () => {
    const raw = summary({
      itemGroupHref: 'https://api.ebay.com/buy/browse/v1/item_group/abc',
      qualifiedPrograms: ['authenticity_guarantee'],
    });
    const normalized = normalizeEbayItemSummary(raw, { itemLevel: true });
    expect(normalized.authenticityGuaranteeStatus).toBe('eligible');
    expect(normalized.qualifiedPrograms).toEqual(['authenticity_guarantee']);

    const searchShape = normalizeEbayItemSummary(raw);
    expect(searchShape.authenticityGuaranteeStatus).toBe('unknown');
  });

  test('mock listings and stale cached rows stay unknown', () => {
    const mock = buildMockBrowseResponse({ searchQuery: 'watch', limit: 4, listingMode: 'mixed' });
    for (const row of mock.itemSummaries) {
      const normalized = normalizeEbayItemSummary(row);
      const slim = slimListingPayload(normalized);
      expect(normalized.authenticityGuaranteeStatus).toBe('unknown');
      expect(normalized.qualifiedPrograms).toBeNull();
      expect(slim.authenticityGuaranteeStatus).toBe('unknown');
    }

    const stale = {
      itemId: 'cached-1',
      title: 'Cached watch',
      price: 100,
      qualifiedPrograms: ['AUTHENTICITY_GUARANTEE'],
    };
    expect(stampUnknownAuthenticity(stale).authenticityGuaranteeStatus).toBe('unknown');
    expect(stampUnknownAuthenticity(stale).qualifiedPrograms).toEqual(['AUTHENTICITY_GUARANTEE']);
    expect(publicAuthenticityFields(stale).authenticityGuaranteeStatus).toBe('unknown');
    expect(slimListingPayload(stale).authenticityGuaranteeStatus).toBe('unknown');

    const alreadyEligible = stampUnknownAuthenticity({
      itemId: 'fresh-1',
      authenticityGuaranteeStatus: 'eligible',
      qualifiedPrograms: ['AUTHENTICITY_GUARANTEE'],
    });
    expect(alreadyEligible.authenticityGuaranteeStatus).toBe('eligible');
  });

  test('guarantee status does not change the recommendation', () => {
    const plain = normalizeEbayItemSummary(summary());
    const guaranteed = normalizeEbayItemSummary(
      summary({ qualifiedPrograms: ['AUTHENTICITY_GUARANTEE'] })
    );
    expect(guaranteed.recommendationType).toBe(plain.recommendationType);
    expect(guaranteed.confidenceScore).toBe(plain.confidenceScore);
    expect(guaranteed.recommendationReason).toBe(plain.recommendationReason);
    expect(plain.authenticityGuaranteeStatus).toBe('unknown');
    expect(guaranteed.authenticityGuaranteeStatus).toBe('eligible');
  });
});
