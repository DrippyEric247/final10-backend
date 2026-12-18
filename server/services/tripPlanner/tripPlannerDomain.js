/**
 * Shared EyeSpySavvy ↔ Final10 trip planner rules.
 * Trip IDs are server-generated. Rewards are never granted here.
 */
const crypto = require('crypto');

const STAGES = Object.freeze([
  'stay',
  'transportation',
  'food',
  'final10',
  'aigo',
  'review',
]);

const STAGE_LABELS = Object.freeze({
  stay: 'Stay',
  transportation: 'Transportation',
  food: 'Food',
  final10: 'Final10 Essentials',
  aigo: 'AI-Go Routes',
  review: 'Review & Earn',
});

const PRODUCT_CATEGORIES = Object.freeze([
  'luggage',
  'adapters',
  'toiletries',
  'travel-comfort',
  'packing',
]);

const REWARD_CLAIM_KEYS = Object.freeze([
  'points',
  'savvy',
  'savvyPoints',
  'amount',
  'xp',
  'claimedBalance',
  'claimedPrestige',
  'awardPoints',
  'reward',
]);

const MOCK_NOTICE =
  'Mock data. This is not live availability, a confirmed reservation, or an actual price.';

const CATALOG_NOTICE =
  'Curated travel catalog. These are not live prices, confirmed stock, or reservations.';

const REWARD_POLICY = Object.freeze({
  awarded: false,
  pointsAwarded: 0,
  reason:
    'Unverified purchases, clicks, mock selections, and client-supplied claims do not earn Savvy.',
});

function mockOption(partial) {
  return Object.freeze({
    dataSource: 'mock',
    availability: 'not_live',
    reservationStatus: 'not_a_reservation',
    priceLabel: 'Sample estimate only — not an actual price',
    notice: MOCK_NOTICE,
    ...partial,
  });
}

const MOCK_STAYS = Object.freeze([
  mockOption({
    id: 'mock_stay_river_north',
    stage: 'stay',
    name: 'River North sample stay',
    destinationHint: 'Chicago',
    sampleEstimate: 189,
    currency: 'USD',
  }),
  mockOption({
    id: 'mock_stay_loop',
    stage: 'stay',
    name: 'Loop sample stay',
    destinationHint: 'Chicago',
    sampleEstimate: 210,
    currency: 'USD',
  }),
]);

const MOCK_TRANSPORT = Object.freeze([
  mockOption({
    id: 'mock_transport_metra',
    stage: 'transportation',
    name: 'Metra sample ride',
    mode: 'train',
    sampleEstimate: 12,
    currency: 'USD',
  }),
  mockOption({
    id: 'mock_transport_rideshare',
    stage: 'transportation',
    name: 'Airport rideshare sample',
    mode: 'rideshare',
    sampleEstimate: 42,
    currency: 'USD',
  }),
]);

const MOCK_FOOD = Object.freeze([
  mockOption({
    id: 'mock_food_loop_dinner',
    stage: 'food',
    name: 'Loop dinner sample',
    sampleEstimate: 28,
    currency: 'USD',
  }),
  mockOption({
    id: 'mock_food_breakfast',
    stage: 'food',
    name: 'Hotel breakfast sample',
    sampleEstimate: 16,
    currency: 'USD',
  }),
]);

const MOCK_ROUTES = Object.freeze([
  mockOption({
    id: 'mock_route_train_first',
    stage: 'aigo',
    name: 'Train-first sample route',
    priceLabel: 'Sample route sketch — not a live fare or booking',
    notice: 'Mock route sketch. This is not a live fare, ticket, or booking.',
  }),
  mockOption({
    id: 'mock_route_rideshare_direct',
    stage: 'aigo',
    name: 'Direct rideshare sample route',
    priceLabel: 'Sample route sketch — not a live fare or booking',
    notice: 'Mock route sketch. This is not a live fare, ticket, or booking.',
  }),
]);

const TRAVEL_CATALOG = Object.freeze([
  Object.freeze({
    id: 'cat_carry_on',
    category: 'luggage',
    title: 'Carry-on suitcase',
    detail: 'Weekend-sized bag for a short city trip.',
    dataSource: 'curated_catalog',
    livePrice: false,
    liveMarketplace: false,
    priceLabel: 'Not a live price',
    notice: CATALOG_NOTICE,
  }),
  Object.freeze({
    id: 'cat_packing_cubes',
    category: 'packing',
    title: 'Packing cube set',
    detail: 'Keeps a three-day bag organized.',
    dataSource: 'curated_catalog',
    livePrice: false,
    liveMarketplace: false,
    priceLabel: 'Not a live price',
    notice: CATALOG_NOTICE,
  }),
  Object.freeze({
    id: 'cat_adapter',
    category: 'adapters',
    title: 'Universal plug adapter',
    detail: 'Useful when the destination uses different outlets.',
    dataSource: 'curated_catalog',
    livePrice: false,
    liveMarketplace: false,
    priceLabel: 'Not a live price',
    notice: CATALOG_NOTICE,
  }),
  Object.freeze({
    id: 'cat_toiletry',
    category: 'toiletries',
    title: 'TSA-sized toiletry kit',
    detail: 'Liquids kit sized for a carry-on.',
    dataSource: 'curated_catalog',
    livePrice: false,
    liveMarketplace: false,
    priceLabel: 'Not a live price',
    notice: CATALOG_NOTICE,
  }),
  Object.freeze({
    id: 'cat_neck_pillow',
    category: 'travel-comfort',
    title: 'Travel neck pillow',
    detail: 'Comfort item for the flight or train.',
    dataSource: 'curated_catalog',
    livePrice: false,
    liveMarketplace: false,
    priceLabel: 'Not a live price',
    notice: CATALOG_NOTICE,
  }),
]);

const STAGE_CATALOGS = Object.freeze({
  stay: MOCK_STAYS,
  transportation: MOCK_TRANSPORT,
  food: MOCK_FOOD,
  aigo: MOCK_ROUTES,
});

class TripPlannerError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = 'TripPlannerError';
    this.status = status;
    this.code = code;
  }
}

function clone(value) {
  return value == null ? value : JSON.parse(JSON.stringify(value));
}

function newId(prefix) {
  return `${prefix}_${crypto.randomBytes(12).toString('hex')}`;
}

function assertNoRewardClaims(body, depth = 0) {
  if (!body || typeof body !== 'object' || depth > 2) return;
  for (const key of REWARD_CLAIM_KEYS) {
    if (Object.prototype.hasOwnProperty.call(body, key) && body[key] != null) {
      throw new TripPlannerError(
        400,
        'CLIENT_REWARD_CLAIM_REJECTED',
        'Client-supplied points, balances, and reward claims are rejected.'
      );
    }
  }
  if (body.selection && typeof body.selection === 'object') {
    assertNoRewardClaims(body.selection, depth + 1);
  }
}

function cleanText(value, max, label) {
  const text = String(value ?? '').trim();
  if (!text || text.length > max) {
    throw new TripPlannerError(400, 'INVALID_TRIP', `${label} is required (max ${max} characters).`);
  }
  return text;
}

function optionalText(value, max) {
  if (value == null) return '';
  const text = String(value).trim();
  if (text.length > max) {
    throw new TripPlannerError(400, 'INVALID_TRIP', `Text exceeds ${max} characters.`);
  }
  return text;
}

function parseDate(value, label) {
  const text = String(value ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) {
    throw new TripPlannerError(400, 'INVALID_TRIP', `${label} must be YYYY-MM-DD.`);
  }
  return text;
}

function parseBudget(value) {
  if (value == null || value === '') return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0 || amount > 1000000) {
    throw new TripPlannerError(400, 'INVALID_TRIP', 'Budget must be a number from 0 to 1000000, or empty.');
  }
  return Math.round(amount * 100) / 100;
}

function parseCategories(value) {
  if (value == null) return [...PRODUCT_CATEGORIES];
  if (!Array.isArray(value) || value.length === 0) {
    throw new TripPlannerError(400, 'INVALID_TRIP', 'Product categories must be a non-empty allowlist.');
  }
  const unique = [];
  for (const entry of value) {
    const category = String(entry || '').trim().toLowerCase();
    if (!PRODUCT_CATEGORIES.includes(category)) {
      throw new TripPlannerError(400, 'INVALID_CATEGORY', `Unknown product category: ${category || '(blank)'}`);
    }
    if (!unique.includes(category)) unique.push(category);
  }
  return unique;
}

function parseItinerary(value) {
  const days = Array.isArray(value?.days) ? value.days : [];
  if (days.length > 21) {
    throw new TripPlannerError(400, 'INVALID_TRIP', 'Itinerary supports at most 21 days.');
  }
  return {
    days: days.map((day, index) => ({
      id: optionalText(day?.id, 64) || `d${index + 1}`,
      label: optionalText(day?.label, 80) || `Day ${index + 1}`,
      location: optionalText(day?.location, 120),
      notes: optionalText(day?.notes, 500),
    })),
  };
}

function emptyStages() {
  const stages = {};
  for (const id of STAGES) {
    stages[id] = {
      id,
      label: STAGE_LABELS[id],
      status: 'pending',
      selection: null,
      revisitRequired: false,
      updatedAt: null,
    };
  }
  return stages;
}

function createTripRecord(userId, input = {}) {
  assertNoRewardClaims(input);
  const departDate = parseDate(input.departDate, 'Departure date');
  const returnDate = parseDate(input.returnDate, 'Return date');
  if (returnDate < departDate) {
    throw new TripPlannerError(400, 'INVALID_TRIP', 'Return date must be on or after the departure date.');
  }
  const now = new Date().toISOString();
  return {
    tripId: newId('trip'),
    userId: String(userId),
    sourceApp: 'savvytrip',
    title: cleanText(input.title, 140, 'Title'),
    destination: cleanText(input.destination, 120, 'Destination'),
    departDate,
    returnDate,
    budget: parseBudget(input.budget),
    currency: 'USD',
    productCategories: parseCategories(input.productCategories),
    itinerary: parseItinerary(input.itinerary),
    stages: emptyStages(),
    currentStage: 'stay',
    handoff: null,
    savedProducts: [],
    pointsAwarded: 0,
    rewards: { ...REWARD_POLICY },
    createdAt: now,
    updatedAt: now,
  };
}

function touch(trip) {
  trip.updatedAt = new Date().toISOString();
  trip.pointsAwarded = 0;
  trip.rewards = { ...REWARD_POLICY };
  return trip;
}

function assertOwner(trip, userId) {
  if (!trip) {
    throw new TripPlannerError(404, 'TRIP_NOT_FOUND', 'Trip not found.');
  }
  if (String(trip.userId) !== String(userId)) {
    throw new TripPlannerError(403, 'TRIP_FORBIDDEN', 'You do not have access to this trip.');
  }
}

function catalogFor(stage) {
  return STAGE_CATALOGS[stage] || null;
}

function resolveSelection(stage, selection) {
  if (selection == null) return null;
  if (typeof selection !== 'object' || Array.isArray(selection)) {
    throw new TripPlannerError(400, 'INVALID_SELECTION', 'Selection must be an object.');
  }
  assertNoRewardClaims(selection);

  if (stage === 'food' && !selection.id && selection.notes != null) {
    return {
      kind: 'notes',
      notes: optionalText(selection.notes, 500),
      dataSource: 'traveler_note',
      notice: 'Traveler note. Not a reservation.',
    };
  }

  if (stage === 'review' || stage === 'final10') {
    return null;
  }

  const catalog = catalogFor(stage);
  if (!catalog) return null;
  const id = String(selection.id || '').trim();
  const found = catalog.find((item) => item.id === id);
  if (!found) {
    throw new TripPlannerError(
      400,
      'UNKNOWN_MOCK_OPTION',
      'Choose a labeled mock option. Live lodging and transportation are not connected.'
    );
  }
  return clone(found);
}

function advancePast(trip, stage) {
  if (trip.currentStage !== stage) return;
  const start = STAGES.indexOf(stage);
  for (let i = start + 1; i < STAGES.length; i += 1) {
    const next = STAGES[i];
    if (trip.stages[next].status !== 'skipped') {
      trip.currentStage = next;
      return;
    }
  }
  trip.currentStage = 'review';
}

function applyStageAction(trip, stage, action, body = {}) {
  assertNoRewardClaims(body);
  if (!STAGES.includes(stage)) {
    throw new TripPlannerError(400, 'UNKNOWN_STAGE', 'Unknown planner stage.');
  }
  if (!['complete', 'continue', 'skip'].includes(action)) {
    throw new TripPlannerError(400, 'UNKNOWN_ACTION', 'Action must be complete, continue, or skip.');
  }

  const record = trip.stages[stage];
  const now = new Date().toISOString();

  if (action === 'complete' && record.status === 'completed') {
    return { duplicate: true };
  }
  if (action === 'skip' && record.status === 'skipped') {
    advancePast(trip, stage);
    return { duplicate: true };
  }
  if (action === 'continue' && record.status === 'completed') {
    advancePast(trip, stage);
    return { duplicate: true };
  }

  if (action === 'skip') {
    if (record.status === 'completed') {
      throw new TripPlannerError(409, 'STAGE_ALREADY_COMPLETED', 'A completed stage cannot be skipped.');
    }
    record.status = 'skipped';
    record.selection = null;
    record.revisitRequired = false;
    record.updatedAt = now;
    advancePast(trip, stage);
    return { duplicate: false };
  }

  if (action === 'continue') {
    if (record.status === 'skipped') {
      record.revisitRequired = false;
      advancePast(trip, stage);
      return { duplicate: false };
    }
    const selection = resolveSelection(stage, body.selection);
    if (selection) record.selection = selection;
    if (record.status !== 'completed') record.status = 'in_progress';
    record.revisitRequired = false;
    record.updatedAt = now;
    advancePast(trip, stage);
    return { duplicate: false };
  }

  const selection = resolveSelection(stage, body.selection);
  if (selection) record.selection = selection;
  record.status = 'completed';
  record.revisitRequired = false;
  record.updatedAt = now;
  advancePast(trip, stage);
  return { duplicate: false };
}

function publicHandoff(trip, final10Origin) {
  const handoff = trip.handoff;
  if (!handoff) return null;
  const origin = String(final10Origin || 'http://localhost:3000').replace(/\/+$/, '');
  return {
    handoffId: handoff.handoffId,
    tripId: trip.tripId,
    sourceApp: 'savvytrip',
    targetApp: 'final10',
    destination: trip.destination,
    departDate: trip.departDate,
    returnDate: trip.returnDate,
    budget: trip.budget,
    currency: trip.currency,
    productCategories: [...trip.productCategories],
    expiresAt: handoff.expiresAt,
    final10Url: `${origin}/trip-essentials?handoff=${encodeURIComponent(handoff.handoffId)}`,
  };
}

function createHandoff(trip, nowMs = Date.now()) {
  if (trip.handoff && Date.parse(trip.handoff.expiresAt) > nowMs) {
    return { duplicate: true };
  }
  const createdAt = new Date(nowMs).toISOString();
  trip.handoff = {
    handoffId: newId('hof'),
    createdAt,
    expiresAt: new Date(nowMs + 24 * 60 * 60 * 1000).toISOString(),
  };
  const stage = trip.stages.final10;
  if (stage.status === 'pending' || stage.status === 'in_progress') {
    stage.status = 'in_progress';
    stage.updatedAt = createdAt;
    stage.revisitRequired = false;
  }
  return { duplicate: false };
}

function receiveHandoff(trip, handoffId, nowMs = Date.now()) {
  if (!trip.handoff || trip.handoff.handoffId !== handoffId) {
    throw new TripPlannerError(404, 'HANDOFF_NOT_FOUND', 'Trip handoff was not found.');
  }
  if (Date.parse(trip.handoff.expiresAt) <= nowMs) {
    throw new TripPlannerError(410, 'HANDOFF_EXPIRED', 'Trip handoff has expired. Start it again from EyeSpySavvy.');
  }
  return {
    tripId: trip.tripId,
    sourceApp: 'savvytrip',
    targetApp: 'final10',
    destination: trip.destination,
    departDate: trip.departDate,
    returnDate: trip.returnDate,
    budget: trip.budget,
    currency: trip.currency,
    productCategories: [...trip.productCategories],
    handoffId: trip.handoff.handoffId,
    validated: true,
  };
}

function discoverProducts(trip) {
  const categories = new Set(trip.productCategories);
  const items = TRAVEL_CATALOG.filter((item) => categories.has(item.category)).map((item) => clone(item));
  return {
    tripId: trip.tripId,
    destination: trip.destination,
    dataSource: 'curated_catalog',
    liveMarketplace: false,
    bookingAvailability: false,
    notice: `${CATALOG_NOTICE} Matched for ${trip.destination}.`,
    items,
  };
}

function isHttpsUrl(value) {
  try {
    const url = new URL(String(value));
    return url.protocol === 'https:' && !url.username && !url.password;
  } catch {
    return false;
  }
}

function saveSelection(trip, input = {}) {
  assertNoRewardClaims(input);
  const now = new Date().toISOString();
  let saved;

  if (input.productId) {
    const product = TRAVEL_CATALOG.find((item) => item.id === String(input.productId));
    if (!product || !trip.productCategories.includes(product.category)) {
      throw new TripPlannerError(400, 'UNKNOWN_PRODUCT', 'That product is not in this trip catalog.');
    }
    saved = {
      ...clone(product),
      kind: 'catalog',
      savedAt: now,
      verifiedPurchase: false,
    };
  } else if (input.url || input.link) {
    const url = String(input.url || input.link || '').trim();
    if (!isHttpsUrl(url)) {
      throw new TripPlannerError(400, 'INVALID_LINK', 'Links must be https URLs.');
    }
    const category = String(input.category || '').trim().toLowerCase();
    if (!trip.productCategories.includes(category)) {
      throw new TripPlannerError(400, 'INVALID_CATEGORY', 'Link category must be one of this trip’s categories.');
    }
    const label = cleanText(input.label, 140, 'Link label');
    const id = `link_${crypto.createHash('sha256').update(url).digest('hex').slice(0, 16)}`;
    saved = {
      id,
      kind: 'link',
      url,
      label,
      title: label,
      category,
      dataSource: 'traveler_link',
      livePrice: false,
      liveMarketplace: false,
      verifiedPurchase: false,
      priceLabel: 'Not a live price',
      notice: 'Saved link. Opening or saving a link does not confirm a purchase or earn Savvy.',
      savedAt: now,
    };
  } else {
    throw new TripPlannerError(400, 'INVALID_SELECTION', 'Provide a catalog productId or an https link.');
  }

  const existing = trip.savedProducts.find((item) => item.id === saved.id);
  if (existing) {
    return { product: existing, duplicate: true };
  }
  trip.savedProducts.push(saved);
  const stage = trip.stages.final10;
  stage.selection = {
    savedCount: trip.savedProducts.length,
    dataSource: 'curated_catalog',
    verifiedPurchase: false,
  };
  stage.updatedAt = now;
  if (stage.status === 'pending') stage.status = 'in_progress';
  return { product: saved, duplicate: false };
}

function patchTrip(trip, input = {}) {
  assertNoRewardClaims(input);
  if (input.title != null) trip.title = cleanText(input.title, 140, 'Title');
  if (input.destination != null) trip.destination = cleanText(input.destination, 120, 'Destination');
  if (input.departDate != null || input.returnDate != null) {
    const departDate = input.departDate != null ? parseDate(input.departDate, 'Departure date') : trip.departDate;
    const returnDate = input.returnDate != null ? parseDate(input.returnDate, 'Return date') : trip.returnDate;
    if (returnDate < departDate) {
      throw new TripPlannerError(400, 'INVALID_TRIP', 'Return date must be on or after the departure date.');
    }
    trip.departDate = departDate;
    trip.returnDate = returnDate;
  }
  if (Object.prototype.hasOwnProperty.call(input, 'budget')) {
    trip.budget = parseBudget(input.budget);
  }
  if (input.productCategories != null) {
    trip.productCategories = parseCategories(input.productCategories);
  }
  if (input.itinerary != null) {
    trip.itinerary = parseItinerary(input.itinerary);
  }
}

function eyespyReturnUrl(trip, eyespyOrigin) {
  const origin = String(eyespyOrigin || 'http://localhost:5173').replace(/\/+$/, '');
  const url = new URL('/planner', `${origin}/`);
  url.searchParams.set('tripId', trip.tripId);
  return url.toString();
}

function toPublicTrip(trip, origins = {}) {
  return {
    ...clone(trip),
    rewards: { ...REWARD_POLICY },
    pointsAwarded: 0,
    returnUrl: eyespyReturnUrl(trip, origins.eyespyOrigin),
    handoff: trip.handoff ? publicHandoff(trip, origins.final10Origin) : null,
    skippedStages: STAGES.filter((id) => trip.stages[id].status === 'skipped'),
  };
}

const SAMPLE_TRIP_INPUT = Object.freeze({
  title: 'Chicago long weekend',
  destination: 'Chicago',
  departDate: '2026-11-06',
  returnDate: '2026-11-09',
  budget: 800,
  currency: 'USD',
  productCategories: ['luggage', 'adapters', 'travel-comfort'],
  itinerary: {
    days: [
      { id: 'd1', label: 'Day 1 · Arrive', location: 'ORD → River North', notes: 'Check in' },
      { id: 'd2', label: 'Day 2 · Explore', location: 'Downtown loop', notes: 'Metra timing' },
      { id: 'd3', label: 'Day 3 · Depart', location: 'ORD outbound', notes: 'Train-first sketch' },
    ],
  },
});

module.exports = {
  STAGES,
  STAGE_LABELS,
  PRODUCT_CATEGORIES,
  MOCK_NOTICE,
  CATALOG_NOTICE,
  REWARD_POLICY,
  MOCK_STAYS,
  MOCK_TRANSPORT,
  MOCK_FOOD,
  MOCK_ROUTES,
  TRAVEL_CATALOG,
  SAMPLE_TRIP_INPUT,
  TripPlannerError,
  clone,
  createTripRecord,
  touch,
  assertOwner,
  assertNoRewardClaims,
  applyStageAction,
  createHandoff,
  receiveHandoff,
  discoverProducts,
  saveSelection,
  patchTrip,
  publicHandoff,
  eyespyReturnUrl,
  toPublicTrip,
};
