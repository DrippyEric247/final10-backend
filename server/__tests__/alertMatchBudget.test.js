const mongoose = require('mongoose');
const Alert = require('../models/Alert');

function auction(bid) {
  return {
    title: 'Sony PlayStation 5 Console',
    currentBid: bid,
    source: { platform: 'ebay' },
    aiScore: { dealPotential: 90 },
  };
}

function alert(extra) {
  return new Alert({
    user: new mongoose.Types.ObjectId(),
    name: 'PS5',
    keywords: ['playstation', '5'],
    minConfidence: 70,
    sources: ['ebay'],
    isActive: true,
    ...extra,
  });
}

describe('alert budget matching', () => {
  test('keeps a listing inside the optional budget and rejects prices outside it', () => {
    const row = alert({ minPrice: 200, maxPrice: 500 });
    expect(row.matchesAuction(auction(350))).toBe(true);
    expect(row.explainAuctionMismatch(auction(150))).toBe('below_min_price');
    expect(row.explainAuctionMismatch(auction(700))).toBe('above_max_price');
  });

  test('does not apply a floor when the customer left minimum blank', () => {
    expect(alert({ maxPrice: 500 }).matchesAuction(auction(40))).toBe(true);
  });
});
