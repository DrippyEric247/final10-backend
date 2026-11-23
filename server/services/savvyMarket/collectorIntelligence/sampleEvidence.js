/**
 * Fixture evidence for tests and the beta sample panel.
 * liveMarketDiscovery is always false. These rows are not market discoveries.
 */

const OBSERVED = '2026-11-20T15:00:00.000Z';

const TRUSTED_SELLER = {
  seller: 'case-break-room',
  sellerFeedbackPercent: 99.6,
  sellerFeedbackCount: 8400,
  sellerAccountAgeDays: 2400,
  sellerTopRated: true,
  sellerReturnsAccepted: true,
  imageUrl: 'https://example.test/photos/item.jpg',
  imageCount: 4,
  currency: 'USD',
  shippingCost: 14,
  fees: 0,
  feesStated: true,
  observedAt: OBSERVED,
};

function sold(price, url, observedAt = OBSERVED) {
  return {
    kind: 'sold_comparable',
    evidenceType: 'sold_price',
    price,
    currency: 'USD',
    sourceUrl: url,
    providerId: 'mock_sold_feed',
    observedAt,
    testFixture: true,
  };
}

function searchDemand(count, history) {
  return {
    kind: 'aggregated_search',
    aggregateCount: count,
    providerId: 'savvy_market_search_demand',
    observedAt: OBSERVED,
    history,
    testFixture: true,
  };
}

const RISING = [
  { aggregateCount: 4, observedAt: '2026-11-01T15:00:00.000Z' },
  { aggregateCount: 11, observedAt: OBSERVED },
];

function sampleCandidates() {
  return [
    {
      evidenceOrigin: 'mock_fixture',
      listing: {
        ...TRUSTED_SELLER,
        id: 'mock-charizard',
        title: 'PSA 10 Pokemon Charizard Base Set 4/102 Unlimited Holo',
        price: 4200,
        condition: 'PSA 10',
        sourceUrl: 'https://example.test/listings/charizard',
        authenticityGuaranteeStatus: 'unknown',
      },
      signals: [
        searchDemand(11, RISING),
        sold(5100, 'https://example.test/sold/charizard-1', '2026-11-02T15:00:00.000Z'),
        sold(4900, 'https://example.test/sold/charizard-2', '2026-11-12T15:00:00.000Z'),
        {
          kind: 'price_history',
          price: 4700,
          currency: 'USD',
          sourceUrl: 'https://example.test/sold/charizard-0',
          providerId: 'mock_sold_feed',
          observedAt: '2026-10-15T15:00:00.000Z',
          testFixture: true,
        },
      ],
    },
    {
      evidenceOrigin: 'mock_fixture',
      listing: {
        ...TRUSTED_SELLER,
        id: 'mock-charizard-dup',
        title: 'PSA 10 Pokemon Charizard Base Set 4/102 Unlimited Holo',
        price: 4200,
        condition: 'PSA 10',
        sourceUrl: 'https://example.test/listings/charizard',
        seller: 'case-break-room',
      },
      signals: [sold(3000, 'https://example.test/sold/charizard-thin')],
    },
    {
      evidenceOrigin: 'mock_fixture',
      listing: {
        id: 'mock-pallet',
        title: 'Wholesale mystery electronics pallet untested',
        price: 19,
        currency: 'USD',
        shippingCost: 0,
        fees: 0,
        feesStated: true,
        seller: 'liquidator-new',
        sellerFeedbackPercent: 88,
        sellerFeedbackCount: 4,
        sellerAccountAgeDays: 20,
        sourceUrl: 'https://example.test/listings/pallet',
        imageUrl: 'https://example.test/photos/pallet.jpg',
        condition: 'Used',
        observedAt: OBSERVED,
      },
      signals: [],
    },
    {
      evidenceOrigin: 'mock_fixture',
      listing: {
        id: 'mock-jordan',
        title: 'Nike Air Jordan 1 Retro High OG Chicago DZ5485-612 size 10',
        price: 180,
        currency: 'USD',
        shippingCost: 12,
        fees: 0,
        feesStated: true,
        condition: 'Used',
        seller: 'fresh-account',
        sellerFeedbackPercent: 88,
        sellerFeedbackCount: 4,
        sellerAccountAgeDays: 12,
        sourceUrl: 'https://example.test/listings/jordan',
        imageUrl: 'https://example.test/photos/jordan.jpg',
        authenticityGuaranteeStatus: 'eligible',
        observedAt: OBSERVED,
      },
      signals: [
        searchDemand(9, RISING),
        sold(420, 'https://example.test/sold/jordan-1'),
        sold(400, 'https://example.test/sold/jordan-2'),
      ],
    },
    {
      evidenceOrigin: 'mock_fixture',
      listing: {
        ...TRUSTED_SELLER,
        id: 'mock-mario',
        title: 'Super Mario World SNES CIB',
        price: 70,
        condition: 'CIB',
        isAuction: true,
        sourceUrl: 'https://example.test/listings/mario',
        authenticityGuaranteeStatus: 'unknown',
      },
      signals: [
        searchDemand(8, RISING),
        sold(140, 'https://example.test/sold/mario-1'),
        sold(150, 'https://example.test/sold/mario-2'),
        {
          kind: 'bid_activity',
          count: 1,
          observed: true,
          providerId: 'mock_auction_feed',
          sourceUrl: 'https://example.test/listings/mario',
          observedAt: OBSERVED,
          testFixture: true,
        },
      ],
    },
    {
      evidenceOrigin: 'mock_fixture',
      listing: {
        ...TRUSTED_SELLER,
        id: 'mock-nwc',
        title: 'Nintendo World Championships 1990 Gold Cartridge',
        price: 9000,
        condition: 'Used',
        sourceUrl: 'https://example.test/listings/nwc',
      },
      signals: [
        searchDemand(6, RISING),
        {
          kind: 'public_discussion',
          title: 'Collectors comparing the 1990 gold cartridge',
          sourceUrl: 'https://example.test/discussions/nwc',
          providerId: 'mock_discussion_index',
          observedAt: OBSERVED,
          testFixture: true,
        },
      ],
    },
    {
      evidenceOrigin: 'mock_fixture',
      listing: {
        ...TRUSTED_SELLER,
        id: 'mock-rolex',
        title: 'Rolex Submariner Date 126610LN 2020',
        price: 11000,
        condition: 'Used',
        shippingCost: null,
        fees: null,
        feesStated: false,
        sourceUrl: 'https://example.test/listings/submariner',
        authenticityGuaranteeStatus: 'eligible',
      },
      signals: [
        searchDemand(7, RISING),
        sold(13500, 'https://example.test/sold/sub-1'),
        sold(13200, 'https://example.test/sold/sub-2'),
      ],
    },
    {
      evidenceOrigin: 'mock_fixture',
      listing: {
        ...TRUSTED_SELLER,
        id: 'mock-trout-lot',
        title: 'Wholesale case of 2020 Topps Chrome Mike Trout PSA 10 #1',
        price: 900,
        condition: 'PSA 10',
        sourceUrl: 'https://example.test/listings/trout-case',
      },
      signals: [
        searchDemand(5, RISING),
        sold(1400, 'https://example.test/sold/trout-1'),
        sold(1500, 'https://example.test/sold/trout-2'),
      ],
    },
  ];
}

const IDENTITY_FIXTURES = [
  { title: 'PSA 10 Pokemon Charizard Base Set 4/102 Unlimited Holo', category: 'trading_cards', specificity: 'exact' },
  { title: 'Nike Air Jordan 1 Retro High OG Chicago DZ5485-612 size 10', category: 'sneakers', specificity: 'exact' },
  { title: 'Rolex Submariner Date 126610LN 2020', category: 'watches', specificity: 'exact' },
  { title: 'Super Mario World SNES CIB', category: 'retro_gaming', specificity: 'exact' },
  { title: 'Sony PlayStation 5 Disc Edition CFI-1215', category: 'electronics', specificity: 'exact' },
  { title: 'Louis Vuitton x Murakami Keepall', category: 'fashion', specificity: 'exact' },
  { title: '1988 BMW E30 M3', category: 'automotive_collectibles', specificity: 'exact' },
  { title: '1881-S Morgan Silver Dollar PCGS MS65', category: 'coins', specificity: 'exact' },
  { title: 'Amazing Spider-Man 300 CGC 9.8', category: 'comics', specificity: 'exact' },
  { title: '1998 Michael Jordan game-used jersey PSA/DNA', category: 'memorabilia', specificity: 'exact' },
  { title: 'sneakers', category: 'sneakers', specificity: 'generic' },
  { title: 'Wholesale lot of 100 mixed Pokemon cards', category: 'trading_cards', specificity: 'generic' },
];

module.exports = {
  sampleCandidates,
  IDENTITY_FIXTURES,
  OBSERVED,
};
