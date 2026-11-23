/**
 * Documented provider configuration for Savvy Scout Market Discovery V0.1.
 * No secret values belong in this module.
 *
 * Authorized discovery uses structured APIs only.
 * Google result pages are not fetched.
 * HTML page inspection stays off unless SAVVY_MARKET_PAGE_FETCH=true, and
 * even then robots.txt, login walls, and private hosts are refused.
 */

const PROVIDER_CONFIGURATION = Object.freeze({
  version: '0.1',
  selectionEnv: 'SAVVY_MARKET_RESEARCH_PROVIDER',
  selectionValues: ['auto', 'ebay', 'bestbuy', 'brave', 'none'],
  defaultSelection: 'auto',
  pageFetchEnv: 'SAVVY_MARKET_PAGE_FETCH',
  pageFetchDefault: false,
  providers: [
    {
      id: 'ebay_browse',
      env: ['EBAY_CLIENT_ID', 'EBAY_CLIENT_SECRET'],
      categories: ['microphone', 'vehicle'],
      evidence: 'Structured Browse API item summaries. Prices are asking prices or current bids, never completed sales.',
      callsPerJob: '1, or 2 when the source budget remains and fewer than 3 same-type alternatives were returned.',
      limits: 'Uses the existing eBay app token and Browse timeout. Do not raise SAVVY_MARKET_SOURCE_BUDGET above 4.',
      estimatedCost: 'Included in the eBay application call quota. A tracked market refresh is at most 2 Browse searches every 7 days.',
    },
    {
      id: 'bestbuy_products',
      env: ['BESTBUY_API_KEY', 'BESTBUY_INTEGRATION_ENABLED'],
      categories: ['microphone'],
      evidence: 'Best Buy Products API salePrice / regularPrice. Retail asking prices, not transaction prices.',
      callsPerJob: '1 when eBay is not selected.',
      limits: 'BESTBUY_MAX_REQUESTS_PER_MINUTE (default 60) already enforced by the Best Buy client.',
      estimatedCost: 'Best Buy developer quota. One product search per research job.',
    },
    {
      id: 'brave_search',
      env: ['SAVVY_MARKET_BRAVE_API_KEY'],
      categories: ['microphone', 'vehicle', 'hotel'],
      evidence: 'Licensed web search titles and URLs only. Snippets are not saved as verified prices.',
      callsPerJob: 'Used only when no structured commerce provider is configured. Price-less hits fail evidence validation.',
      limits: 'One request per job. Result pages are not downloaded.',
      estimatedCost: 'Brave Search API list price applies per request. Leave the key unset to avoid charges.',
    },
    {
      id: 'lodging',
      env: ['SAVVY_MARKET_LODGING_API_KEY'],
      categories: ['hotel'],
      evidence: 'No lodging adapter is implemented in V0.1. A key alone does not create hotel rates.',
      callsPerJob: '0',
      limits: 'Hotel comparisons stay unavailable until a licensed lodging adapter exists.',
      estimatedCost: 'None in V0.1.',
    },
  ],
  notPermitted: [
    'Scraping Google search result pages',
    'Bypassing CAPTCHA, login, or paywall',
    'Treating fixture data or model guesses as live market facts',
    'Inferring a sale because a listing disappeared',
  ],
});

function describeProviderConfiguration() {
  return PROVIDER_CONFIGURATION;
}

module.exports = {
  PROVIDER_CONFIGURATION,
  describeProviderConfiguration,
};
