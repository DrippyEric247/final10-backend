const {
  addCollectedCard,
  applyLiveBrowseItem,
  browseItemId,
  recordResale,
  verifyCollectedCard,
} = require('../lib/dealCardLibrary');

describe('deal card library', () => {
  test('keeps a saved card when the live listing has ended and records a real price drop', () => {
    const saved = applyLiveBrowseItem(
      { listingId: '123', title: 'Nike Dunk', price: 120, priceAlert: true, availabilityStatus: 'Saved' },
      {
        title: 'Nike Dunk',
        price: { value: '90.00' },
        itemEndDate: '2000-01-01T00:00:00.000Z',
        estimatedAvailabilities: [{ estimatedAvailabilityStatus: 'OUT_OF_STOCK' }],
      }
    );
    expect(saved.availabilityStatus).toBe('Ended or sold');
    expect(saved.title).toBe('Nike Dunk');
    expect(saved.price).toBe(90);
    expect(saved.priceDrop.from).toBe(120);
    expect(browseItemId('123')).toBe('v1|123|0');
  });

  test('a second copy of the same listing is rejected', () => {
    const first = addCollectedCard([], { listingId: '123', title: 'PS5', purchasePrice: 400 });
    const second = addCollectedCard([first.entry], { listingId: '123', title: 'PS5' });
    expect(second.error).toMatch(/already/);
  });

  test('self-reported purchases stay pending and a listing visit does not verify them', () => {
    const created = addCollectedCard([], { listingId: '55', purchasePrice: 20, purchaseDate: '2026-01-02' });
    expect(created.entry.verificationStatus).toBe('pending_verification');
    expect(created.entry.pointsAwarded).toBe(0);
    const visited = verifyCollectedCard(created.entry, [
      { status: 'completed', source: 'watch_listing', meta: { listingId: '55' }, transactionId: 'tx' },
    ]);
    expect(visited.verified).toBe(false);
    expect(visited.verificationStatus).toBe('pending_verification');
    expect(visited.pointsAwarded).toBe(0);
  });

  test('a supported purchase transaction verifies the card without awarding points', () => {
    const created = addCollectedCard([], { listingId: '55', purchasePrice: 20 });
    const verified = verifyCollectedCard(created.entry, [
      { status: 'completed', source: 'ebay_order', meta: { listingId: '55' }, transactionId: 'order-1' },
    ]);
    expect(verified.verified).toBe(true);
    expect(verified.pointsAwarded).toBe(0);
    expect(verified.verificationMethod).toBe('transaction');
  });

  test('resale keeps the original purchase record', () => {
    const created = addCollectedCard([], { listingId: '9', purchasePrice: 50, purchaseDate: '2026-02-01' });
    const resold = recordResale(created.entry, { price: 80, date: '2026-03-01' });
    expect(resold.heldStatus).toBe('resold');
    expect(resold.purchasePrice).toBe(50);
    expect(resold.resaleHistory).toHaveLength(1);
    expect(resold.future.sellerCardConversion).toBe('not_started');
  });
});