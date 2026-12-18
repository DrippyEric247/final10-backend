const PURCHASE_VERIFICATION_SOURCES = new Set(['verified_purchase', 'ebay_order']);

function clean(value, max = 240) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text ? text.slice(0, max) : '';
}

function money(value) {
  const amount = Number(value);
  return Number.isFinite(amount) && amount >= 0 ? amount : null;
}

function browseItemId(listingId) {
  const id = clean(listingId, 80);
  if (!id) return null;
  if (id.startsWith('v1|')) return id;
  return /^\d+$/.test(id) ? `v1|${id}|0` : null;
}

function serializeWatch(entry) {
  return {
    listingId: clean(entry.listingId, 80),
    title: clean(entry.title, 180),
    image: clean(entry.image, 500),
    url: clean(entry.url, 500),
    sellerId: clean(entry.sellerId, 80),
    watchedAt: entry.watchedAt || null,
    price: money(entry.price),
    currency: clean(entry.currency, 8) || 'USD',
    condition: clean(entry.condition, 80),
    brand: clean(entry.brand, 80),
    model: clean(entry.model, 80),
    category: clean(entry.category, 80),
    description: clean(entry.description, 280),
    shipping: clean(entry.shipping, 80),
    aspects: entry.aspects || null,
    rarityTier: clean(entry.rarityTier, 24),
    isAuction: Boolean(entry.isAuction),
    endsAt: entry.endsAt || null,
    availabilityStatus: clean(entry.availabilityStatus, 40) || 'Saved',
    priceAlert: Boolean(entry.priceAlert),
    priceDrop: entry.priceDrop || null,
    cardSnapshot: entry.cardSnapshot || null,
  };
}

function applySnapshot(entry, body = {}) {
  const next = entry;
  const fields = ['title', 'image', 'url', 'sellerId', 'condition', 'brand', 'model', 'category', 'description', 'shipping', 'rarityTier', 'currency'];
  fields.forEach((key) => {
    const value = clean(body[key], key === 'description' ? 280 : key === 'image' || key === 'url' ? 500 : 180);
    if (value) next[key] = value;
  });
  const price = money(body.price);
  if (price != null) next.price = price;
  if (body.aspects) next.aspects = body.aspects;
  if (body.cardSnapshot && typeof body.cardSnapshot === 'object') next.cardSnapshot = body.cardSnapshot;
  if (body.isAuction != null) next.isAuction = Boolean(body.isAuction);
  if (body.endsAt) {
    const ends = new Date(body.endsAt);
    if (!Number.isNaN(ends.getTime())) next.endsAt = ends;
  }
  if (!next.availabilityStatus) next.availabilityStatus = 'Saved';
  return next;
}

function applyLiveBrowseItem(entry, item) {
  const next = { ...serializeWatch(entry) };
  const price = money(item?.price?.value ?? item?.price);
  if (price != null) {
    if (next.priceAlert && next.price != null && price < next.price) {
      next.priceDrop = { from: next.price, to: price, at: new Date().toISOString() };
    }
    next.price = price;
  }
  const title = clean(item?.title, 180);
  if (title) next.title = title;
  const condition = clean(item?.condition, 80);
  if (condition) next.condition = condition;
  const image = clean(item?.image?.imageUrl, 500);
  if (image) next.image = image;
  if (Array.isArray(item?.localizedAspects)) next.aspects = item.localizedAspects;
  const description = clean(item?.shortDescription, 280);
  if (description) next.description = description;
  const shipping = item?.shippingOptions?.[0];
  if (shipping?.shippingCost?.value === '0' || shipping?.shippingCost?.value === 0) next.shipping = 'Free shipping';
  else if (shipping?.shippingCost?.value != null) next.shipping = `Shipping ${shipping.shippingCost.value}`;
  const ended = item?.itemEndDate && new Date(item.itemEndDate).getTime() < Date.now();
  const availability = item?.estimatedAvailabilities?.[0]?.estimatedAvailabilityStatus;
  if (ended || availability === 'OUT_OF_STOCK') next.availabilityStatus = 'Ended or sold';
  else if (availability) next.availabilityStatus = 'Available';
  else next.availabilityStatus = next.availabilityStatus || 'Saved';
  if (item?.itemEndDate) next.endsAt = item.itemEndDate;
  next.liveCheckedAt = new Date().toISOString();
  return next;
}

function addCollectedCard(items, input) {
  const listingId = clean(input.listingId, 80);
  if (!listingId) return { error: 'A listing reference is required.' };
  if ((items || []).some((row) => clean(row.listingId, 80) === listingId)) {
    return { error: 'That deal card is already in your collection.' };
  }
  const price = money(input.purchasePrice);
  const purchaseDate = input.purchaseDate ? new Date(input.purchaseDate) : new Date();
  const entry = {
    listingId,
    title: clean(input.title, 180),
    image: clean(input.image, 500),
    url: clean(input.url, 500),
    rarityTier: clean(input.rarityTier, 24),
    brand: clean(input.brand, 80),
    model: clean(input.model, 80),
    category: clean(input.category, 80),
    condition: clean(input.condition, 80),
    description: clean(input.description, 280),
    aspects: input.aspects || null,
    currency: clean(input.currency, 8) || 'USD',
    cardSnapshot: input.cardSnapshot && typeof input.cardSnapshot === 'object' ? input.cardSnapshot : null,
    purchasePrice: price,
    purchaseDate: Number.isNaN(purchaseDate.getTime()) ? new Date() : purchaseDate,
    verificationStatus: 'pending_verification',
    verificationMethod: 'self_reported',
    pointsAwarded: 0,
    marketEvidence: input.marketEvidence && typeof input.marketEvidence === 'object' ? input.marketEvidence : null,
    estimatedMarketValue: money(input.estimatedMarketValue),
    purchaseHistory: [{
      price,
      date: Number.isNaN(purchaseDate.getTime()) ? new Date() : purchaseDate,
      status: 'pending_verification',
      note: 'Self-reported purchase. Listing visits do not confirm it.',
    }],
    resaleHistory: [],
    heldStatus: 'held',
    future: {
      sellerCardConversion: 'not_started',
      recapEligible: true,
      showcaseEligible: true,
    },
    createdAt: new Date(),
  };
  return { entry };
}

function verifyCollectedCard(entry, transactions) {
  const match = (transactions || []).find((tx) => (
    tx.status === 'completed'
    && PURCHASE_VERIFICATION_SOURCES.has(tx.source)
    && String(tx.meta?.listingId || '') === String(entry.listingId)
  ));
  if (!match) {
    return {
      ...entry,
      verificationStatus: 'pending_verification',
      pointsAwarded: 0,
      verified: false,
    };
  }
  return {
    ...entry,
    verificationStatus: 'verified',
    verificationMethod: 'transaction',
    pointsAwarded: 0,
    verified: true,
    verificationTransactionId: match.transactionId,
  };
}

function recordResale(entry, input) {
  const price = money(input.price);
  const date = input.date ? new Date(input.date) : new Date();
  return {
    ...entry,
    heldStatus: 'resold',
    purchasePrice: entry.purchasePrice,
    purchaseDate: entry.purchaseDate,
    verificationStatus: entry.verificationStatus,
    resaleHistory: [
      ...(entry.resaleHistory || []),
      { price, date, note: clean(input.note, 180) },
    ],
  };
}

module.exports = {
  PURCHASE_VERIFICATION_SOURCES,
  browseItemId,
  serializeWatch,
  applySnapshot,
  applyLiveBrowseItem,
  addCollectedCard,
  verifyCollectedCard,
  recordResale,
};
