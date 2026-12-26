const mongoose = require('mongoose');
const Alert = require('../models/Alert');
const {
  alertMatchesListing,
  buildDiscoveryQuery,
  explainSearchIntelligenceMismatch,
  normalizeSearchText,
} = require('../lib/scoutIntelligence/searchIntelligence');

function jordanAlert(extra = {}) {
  return new Alert({
    user: new mongoose.Types.ObjectId(),
    name: 'jordans 1 travis scott',
    keywords: ['jordans', '1', 'travis', 'scott'],
    minConfidence: 0,
    sources: ['ebay'],
    isActive: true,
    ...extra,
  });
}

const legitimateJordan = {
  title: "Jordan 1 Retro Low OG SP Travis Scott Reverse Mocha Men's DM7866-162 Size 12",
  currentBid: 420,
  condition: 'good',
  marketplaceCondition: 'Pre-owned',
  source: { platform: 'ebay', externalId: 'v1|123|0' },
  aiScore: { dealPotential: 80 },
};

describe('Savvy Scout Search Intelligence V1', () => {
  test('normalizes punctuation and spacing', () => {
    expect(normalizeSearchText('Travis-Scott  Reverse_Mocha')).toBe('travis scott reverse mocha');
  });

  test('matches punctuation and spacing variants of the same product', () => {
    const alert = jordanAlert();
    expect(alert.matchesAuction({
      ...legitimateJordan,
      title: "Jordan-1 Retro Low OG SP Travis_Scott Reverse Mocha Size 12",
    })).toBe(true);
  });

  test('matches the existing Jordans alert to a legitimate Jordan 1 Travis Scott listing', () => {
    const alert = jordanAlert();
    expect(alert.matchesAuction(legitimateJordan)).toBe(true);
    expect(alert.explainAuctionMismatch(legitimateJordan)).toBeNull();
    expect(buildDiscoveryQuery(alert.keywords)).toBe('jordan 1 travis scott');
  });

  test('does not treat a different Jordan model as a match', () => {
    const alert = jordanAlert();
    const otherModel = {
      ...legitimateJordan,
      title: "Jordan 4 Retro Travis Scott Olive Men's Size 12",
    };
    expect(alert.matchesAuction(otherModel)).toBe(false);
    expect(alert.explainAuctionMismatch(otherModel)).toMatch(/keyword_miss:1/);
  });

  test('does not let a size number satisfy a requested model number', () => {
    const alert = jordanAlert();
    const sizeOnly = {
      ...legitimateJordan,
      title: "Jordan Retro High Travis Scott Men's Size 1",
    };
    expect(explainSearchIntelligenceMismatch(alert, sizeOnly)).toMatch(/keyword_miss:1/);
  });

  test('expands product abbreviations without loosening model identity', () => {
    const alert = new Alert({
      user: new mongoose.Types.ObjectId(),
      name: 'PS5',
      keywords: ['ps5'],
      minConfidence: 0,
      sources: ['ebay'],
      isActive: true,
    });
    expect(alert.matchesAuction({
      title: 'Sony PlayStation 5 Console',
      currentBid: 350,
      source: { platform: 'ebay' },
      aiScore: { dealPotential: 90 },
    })).toBe(true);
    expect(alert.matchesAuction({
      title: 'Sony PlayStation 4 Console',
      currentBid: 150,
      source: { platform: 'ebay' },
      aiScore: { dealPotential: 90 },
    })).toBe(false);
  });

  test('keeps requested size, condition, budget, and authenticity strict', () => {
    const sized = jordanAlert({ context: { size: '10', condition: 'new', requireAuthentic: true } });
    expect(sized.explainAuctionMismatch(legitimateJordan)).toBe('size_mismatch');

    const authenticNew = {
      ...legitimateJordan,
      title: "Jordan 1 Retro Low OG SP Travis Scott Reverse Mocha Size 10",
      marketplaceCondition: 'New',
      condition: 'new',
      authenticityGuaranteeStatus: 'verified',
    };
    expect(sized.matchesAuction(authenticNew)).toBe(true);

    const overBudget = jordanAlert({ maxPrice: 200 });
    expect(overBudget.explainAuctionMismatch(legitimateJordan)).toBe('above_max_price');
  });

  test('rejects unrelated listings even when a collaborator name matches', () => {
    expect(alertMatchesListing(jordanAlert(), {
      title: 'Travis Scott Cactus Jack Hoodie Size 12',
      currentBid: 80,
      source: { platform: 'ebay' },
    })).toBe(false);
  });

  test('uses product context to reject negated, packaging-only, and non-footwear listings', () => {
    const alert = jordanAlert();
    expect(explainSearchIntelligenceMismatch(alert, {
      ...legitimateJordan,
      title: 'Saucony Progrid Triumph 4 Size 10 Not Jordan 1 Travis Scott',
    })).toBe('negated_product');
    expect(explainSearchIntelligenceMismatch(alert, {
      ...legitimateJordan,
      title: 'Nike Air Jordan 1 Low OG SP Travis Scott Reverse Mocha box',
    })).toBe('product_context_mismatch');
    expect(explainSearchIntelligenceMismatch(alert, {
      ...legitimateJordan,
      title: 'Coldsins Jack The Ripper Jordan 1 Travis Scott Labubu Size 8',
    })).toBe('product_context_mismatch');
    expect(alert.matchesAuction({
      ...legitimateJordan,
      title: 'Air Jordan 1 Retro Low OG x Travis Scott Olive Men US 9.5 - NO BOX',
    })).toBe(true);
  });
});
