/**
 * Sources Collector Intelligence V1 can name, and sources it does not have.
 * No credentials are read or required here.
 */

const SOURCE_GAPS = Object.freeze({
  connectedNow: [
    {
      id: 'savvy_market_search_demand',
      use: 'Privacy-aware aggregated search counts already stored by Market Discovery.',
      limitation: 'Counts are demand signals only. They are not sales or prices.',
    },
    {
      id: 'listing_trust',
      use: 'Existing seller-trust and authenticity-guarantee evidence on a supplied listing.',
      limitation: 'Trust does not create a market value.',
    },
    {
      id: 'asking_price_observations',
      use: 'Verified asking prices or current bids already accepted by the Savvy Evidence Standard.',
      limitation: 'Asking prices are not completed sales and cannot support a high-confidence Best Move by themselves.',
    },
  ],
  neededBeforeLiveDiscovery: [
    {
      id: 'completed_sales',
      examples: ['eBay Marketplace Insights or another licensed sold-comps feed'],
      why: 'Browse API results used by Market Discovery are asking prices and current bids. A sold price is stored only when a permitted source returns one.',
    },
    {
      id: 'watch_and_bid_counts',
      examples: ['Listing payloads that explicitly include watchCount and bidCount'],
      why: 'A missing count is not treated as zero competition.',
    },
    {
      id: 'population_or_print_run',
      examples: ['Grading-service population reports', 'Publisher print-run statements'],
      why: 'Words such as rare in a title are not scarcity evidence.',
    },
    {
      id: 'category_markets',
      examples: [
        'Trading-card catalog and sold-comps API',
        'Sneaker marketplace sold feed',
        'Watch reference and sold feed',
        'Retro-game price guide with licensed sold data',
        'Coin census and auction archives',
        'Comic census and sold feed',
        'Authenticated memorabilia registry',
      ],
      why: 'Exact identity parsing does not prove that collectors are paying a given price.',
    },
    {
      id: 'public_discussion',
      examples: ['Licensed search citations with a public URL and observation time'],
      why: 'Forum text is not scraped, and a discussion is not a sale.',
    },
  ],
  notPermitted: [
    'Inventing sold prices, demand counts, or population numbers',
    'Treating a disappeared listing as a completed sale',
    'Labeling fixture or caller-supplied examples as live market discoveries',
    'Storing individual user search history in a collector record',
    'Changing production credentials or subscription, reward, and economy rules',
  ],
});

function describeSourceGaps() {
  return SOURCE_GAPS;
}

module.exports = {
  SOURCE_GAPS,
  describeSourceGaps,
};
