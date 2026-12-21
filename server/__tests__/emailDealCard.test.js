const { buildDealCardDeepLink, parseDealCardPath } = require('../lib/dealCardDeepLink');
const { buildEmailDealCardHtml, buildEmailDealCardText } = require('../templates/email/emailDealCard');
const { buildSavvyScoutDealFoundEmail } = require('../templates/email/savvyScoutDealFoundTemplate');
const { buildSavvyScoutMonthlyReportEmail } = require('../templates/email/savvyScoutMonthlyReportTemplate');

describe('email Deal Card V2', () => {
  const listingId = 'v1|397344467509|0';

  test('builds a stable Final10 deep link for one listing', () => {
    const url = buildDealCardDeepLink('https://final10-beta.vercel.app', {
      marketplace: 'ebay',
      listingId,
    });
    expect(url).toBe('https://final10-beta.vercel.app/deal-card/ebay/v1%7C397344467509%7C0');
    expect(parseDealCardPath('/deal-card/ebay/v1%7C397344467509%7C0')).toEqual({
      marketplace: 'ebay',
      listingId,
    });
  });

  test('rejects search pages and unknown listing ids', () => {
    expect(buildDealCardDeepLink('https://final10.app', { listingId: 'not a listing' })).toBeNull();
    expect(parseDealCardPath('/local-deals?q=Meta')).toBeNull();
  });

  test('renders an unwrapped card without placeholder stats or marketplace checkout links', () => {
    const html = buildEmailDealCardHtml({
      productTitle: 'Meta Quest 2 VR Full Kit',
      productImage: 'https://i.ebayimg.com/images/g/VBYAAeSwi8hpFfhE/s-l500.jpg',
      currentPrice: 200,
      condition: 'Used',
      shippingSummary: 'Free shipping',
      sellerFeedbackPercent: 99.9,
      sellerFeedbackCount: 1204,
      viewDealUrl: 'https://final10.app/deal-card/ebay/v1%7C397344467509%7C0',
      coinImageUrl: 'https://final10.app/assets/email/savvy-s-coin.png',
      marketplace: 'ebay',
    });
    expect(html).toContain('Meta Quest 2 VR Full Kit');
    expect(html).toContain('View Deal');
    expect(html).toContain('/deal-card/ebay/');
    expect(html).toContain('99.9% positive');
    expect(html).toContain('savvy-s-coin.png');
    expect(html).not.toContain('ebay.com/itm');
    expect(html).not.toContain('Ranked Above');
    expect(html).not.toContain('You Save');
    expect(html).not.toContain('—');
  });

  test('omits seller feedback, rarity, and savings when they were not verified', () => {
    const text = buildEmailDealCardText({
      productTitle: 'Meta Quest 2',
      currentPrice: 200,
      rarityTier: 'legendary',
      viewDealUrl: 'https://final10.app/deal-card/ebay/397344467509',
    });
    expect(text).not.toContain('Seller feedback');
    expect(text).not.toContain('Card rarity');
    expect(text).not.toContain('Save');
  });

  test('alert email View Deal opens the Final10 card, not eBay', () => {
    const built = buildSavvyScoutDealFoundEmail({
      productTitle: 'Meta Quest 2 VR Full Kit',
      currentPrice: 200,
      listingId,
      marketplace: 'ebay',
      viewDealUrl: 'https://www.ebay.com/itm/397344467509',
      savingsAmount: '',
      rankedAbovePercent: null,
    });
    expect(built.html).toContain('/deal-card/ebay/v1%7C397344467509%7C0');
    expect(built.html).not.toContain('https://www.ebay.com/itm/397344467509');
    expect(built.html).not.toContain('Strong savings potential');
    expect(built.html).not.toContain('Ranked Above');
    expect(built.text).not.toContain('Savings:');
    expect(built.html).toContain('Unsubscribe');
  });

  test('monthly report includes matched deal cards when listings exist', () => {
    const built = buildSavvyScoutMonthlyReportEmail({
      userName: 'Eric',
      matchedDeals: [{
        productTitle: 'Meta Quest 2 VR Full Kit',
        currentPrice: 200,
        listingId,
        marketplace: 'ebay',
      }],
    });
    expect(built.html).toContain('Matched deals');
    expect(built.html).toContain('/deal-card/ebay/v1%7C397344467509%7C0');
    expect(built.text).toContain('MATCHED DEALS');
  });
});
