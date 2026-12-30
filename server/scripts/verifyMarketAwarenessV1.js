const { pathToFileURL } = require('url');
const path = require('path');

const CASES = [
  { query: 'playstation 5', expectCategory: 'consoles', expectMarket: 'bestbuy' },
  { query: 'jordan 1', expectCategory: 'sneakers', expectMarket: 'stockx' },
  { query: 'iphone 13', expectCategory: 'phones', expectMarket: 'swappa' },
  { query: 'rolex submariner', expectCategory: 'watches', expectMarket: 'chrono24' },
  { query: 'pokemon charizard', expectCategory: 'cards', expectMarket: 'tcgplayer' },
];

async function fetchEbay(query) {
  const url = `https://final10-backend-beta-beta.up.railway.app/api/ebay/search?q=${encodeURIComponent(query)}&limit=5&listingMode=auction`;
  const res = await fetch(url);
  const json = await res.json();
  return {
    status: res.status,
    mock: Boolean(json.mock),
    items: Array.isArray(json.items) ? json.items : [],
  };
}

async function main() {
  const core = await import(pathToFileURL(path.join(__dirname, '../../packages/savvy-core/src/marketAwareness/index.js')).href);
  const report = { cases: [], honesty: true };
  for (const testCase of CASES) {
    const ebay = await fetchEbay(testCase.query);
    const awareness = core.suggestAlternativeMarketplaces({ query: testCase.query });
    const verified = core.sanitizeVerifiedListings(ebay.items);
    const genuine = ebay.items.filter((item) => String(item.itemId || item.id || '').startsWith('v1|') && /ebay\.com\/itm\//.test(String(item.itemWebUrl || item.url || '')));
    const relevant = awareness.category === testCase.expectCategory
      && awareness.suggestions.some((row) => row.id === testCase.expectMarket);
    const honest = awareness.suggestions.every((row) => (
      row.evidenceClass === 'general_marketplace_guidance'
      && row.liveData === false
      && row.prices == null
      && row.availability == null
      && row.partnershipClaim === false
      && /^https:\/\//.test(row.outboundUrl)
    )) && verified.every((row) => row.evidenceClass === 'verified_marketplace_listing');
    report.cases.push({
      query: testCase.query,
      ebayStatus: ebay.status,
      mock: ebay.mock,
      genuineCount: genuine.length,
      sampleItemId: genuine[0]?.itemId || genuine[0]?.id || null,
      sampleTitle: genuine[0]?.title || null,
      category: awareness.category,
      suggestions: awareness.suggestions.map((row) => row.name),
      relevant,
      honest,
    });
    if (!relevant || !honest || ebay.mock || genuine.length < 1) report.honesty = false;
  }
  console.log(JSON.stringify(report, null, 2));
  if (!report.honesty) process.exit(1);
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
