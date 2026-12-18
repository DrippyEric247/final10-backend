/**
 * Bounded live eBay Browse verification for Buyer Protection V1.
 * Usage (beta worktree, credentials from local env file — never commit secrets):
 *   $env:FINAL10_EBAY_ENV="C:\path\to\server\.env"
 *   node scripts/buyerProtectionLiveProbe.js
 *
 * Writes JSON summary to stdout; optional --write-report for docs artifact.
 */

const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const envPath =
  process.env.FINAL10_EBAY_ENV ||
  path.join(__dirname, '..', '.env');
require('dotenv').config({ path: envPath });

const { ebayBrowseGet } = require('../services/ebayBrowseClient');
const { normalizeEbayItemSummary } = require('../services/ebayListingNormalizer');
const {
  resolveAuthenticityGuarantee,
  applyItemDetailAuthenticity,
} = require('../services/ebayAuthenticityGuarantee');
const { captureBrowseAuthEvidence } = require('../services/ebayBrowseAuthEvidence');

const SEARCHES = [
  { id: 'aj4_m10', q: 'Air Jordan 4 men size 10', vertical: 'sneakers' },
  { id: 'aj11_m10', q: 'Air Jordan 11 men size 10', vertical: 'sneakers' },
  { id: 'dunk_m10', q: 'Nike Dunk Low men size 10', vertical: 'sneakers' },
  { id: 'seiko', q: 'Seiko men watch', vertical: 'watches' },
  { id: 'invicta', q: 'Invicta men watch', vertical: 'watches' },
  { id: 'rolex_sub', q: 'Rolex Submariner', vertical: 'watches' },
];

const SEARCH_LIMIT = Math.min(8, Number(process.env.BP_PROBE_SEARCH_LIMIT) || 8);
const MAX_ITEM_DETAIL = Math.min(6, Number(process.env.BP_PROBE_ITEM_DETAIL_MAX) || 6);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function pickSellerPublic(seller) {
  if (!seller || typeof seller !== 'object') return null;
  return {
    feedbackScore: seller.feedbackScore ?? null,
    feedbackPercentage: seller.feedbackPercentage ?? seller.positiveFeedbackPercentage ?? null,
    usernamePresent: Boolean(seller.username),
  };
}

function summarizeRawSummary(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const keys = Object.keys(raw).sort();
  const evidence = captureBrowseAuthEvidence(raw);
  const resolved = resolveAuthenticityGuarantee(raw, { itemLevel: false });
  return {
    itemId: raw.itemId,
    title: String(raw.title || '').slice(0, 120),
    itemWebUrl: raw.itemWebUrl || null,
    condition: raw.condition ?? null,
    price: raw.price?.value ?? null,
    currency: raw.price?.currency ?? null,
    shippingOptions: Array.isArray(raw.shippingOptions)
      ? raw.shippingOptions.slice(0, 2).map((s) => ({
          cost: s.shippingCost?.value ?? null,
          type: s.shippingCostType ?? s.type ?? null,
        }))
      : null,
    seller: pickSellerPublic(raw.seller),
    topLevelKeys: keys,
    hasQualifiedProgramsKey: Object.prototype.hasOwnProperty.call(raw, 'qualifiedPrograms'),
    qualifiedPrograms: evidence.qualifiedPrograms,
    authenticityGuaranteeObjectPresent: evidence.authenticityGuaranteeObjectPresent,
    authenticityVerificationProgramListed: evidence.authenticityVerificationProgramListed,
    addOnServicesPresent: Object.prototype.hasOwnProperty.call(raw, 'addOnServices'),
    addOnServices: evidence.addOnServices,
    groupedSummary: Boolean(raw.itemGroupHref || raw.itemGroupType),
    resolverStatus: resolved.authenticityGuaranteeStatus,
    authenticationStatus:
      resolved.authenticityGuaranteeStatus === 'eligible'
        ? 'CONFIRMED_ELIGIBLE'
        : resolved.authenticityGuaranteeStatus === 'ineligible'
          ? 'NOT_ELIGIBLE'
          : 'NOT_CONFIRMED',
  };
}

async function loadBuyerProtection() {
  const modPath = pathToFileURL(
    path.join(__dirname, '../../packages/savvy-core/src/intelligence/buyerProtectionIntelligence.js')
  ).href;
  return import(modPath);
}

async function run() {
  const started = new Date().toISOString();
  const bp = await loadBuyerProtection();
  const report = {
    started,
    envFileUsed: envPath,
    ebayEnv: process.env.EBAY_ENV || 'unknown',
    searches: [],
    listings: [],
    itemDetailComparisons: [],
    aggregates: {
      listingsInspected: 0,
      confirmedEligible: 0,
      notEligible: 0,
      notConfirmed: 0,
      elevatedOrHighRisk: 0,
      protectedPicksCount: 0,
      reviewedCount: 0,
      allListingsCount: 0,
    },
    apiNotes: [],
    errors: [],
  };

  const detailCandidates = [];

  for (const search of SEARCHES) {
    const block = { id: search.id, query: search.q, vertical: search.vertical, items: [], error: null };
    try {
      await sleep(400);
      const data = await ebayBrowseGet('item_summary/search', {
        q: search.q,
        limit: String(SEARCH_LIMIT),
        sort: 'bestMatch',
      });
      const summaries = Array.isArray(data?.itemSummaries) ? data.itemSummaries : [];
      if (!summaries.length) {
        block.error = 'empty_result_set';
        report.searches.push(block);
        continue;
      }
      if (block.items.length === 0) {
        const keyUnion = new Set();
        summaries.slice(0, 3).forEach((s) => Object.keys(s).forEach((k) => keyUnion.add(k)));
        block.sampleSummaryKeys = [...keyUnion].sort();
      }
      for (const raw of summaries) {
        const rawAudit = summarizeRawSummary(raw);
        const normalized = normalizeEbayItemSummary(raw);
        const risk = bp.assessCounterfeitRisk(normalized);
        const row = {
          searchId: search.id,
          vertical: search.vertical,
          ...rawAudit,
          normalizedAuthenticationStatus: normalized.authenticationStatus,
          riskLevel: risk.level,
          riskScore: risk.score,
          riskHeadline: risk.headline,
          scoutEvidenceIds: (risk.evidence || []).map((e) => e.id),
        };
        block.items.push(row);
        report.listings.push(row);
        report.aggregates.listingsInspected += 1;
        if (normalized.authenticationStatus === 'CONFIRMED_ELIGIBLE') report.aggregates.confirmedEligible += 1;
        else if (normalized.authenticationStatus === 'NOT_ELIGIBLE') report.aggregates.notEligible += 1;
        else report.aggregates.notConfirmed += 1;
        if (risk.level === 'elevated' || risk.level === 'high_concern') {
          report.aggregates.elevatedOrHighRisk += 1;
        }
        if (detailCandidates.length < MAX_ITEM_DETAIL * 2) {
          detailCandidates.push({
            itemId: raw.itemId,
            searchId: search.id,
            searchAuth: normalized.authenticationStatus,
          });
        }
      }
    } catch (err) {
      block.error = {
        message: String(err.message || err).slice(0, 240),
        status: err.status,
        code: err.code,
      };
      report.errors.push({ search: search.id, ...block.error });
    }
    report.searches.push(block);
  }

  const pickedForDetail = [];
  const seen = new Set();
  for (const c of detailCandidates) {
    if (pickedForDetail.length >= MAX_ITEM_DETAIL) break;
    if (!c.itemId || seen.has(c.itemId)) continue;
    seen.add(c.itemId);
    pickedForDetail.push(c);
  }

  for (const pick of pickedForDetail) {
    try {
      await sleep(500);
      const itemIdEnc = encodeURIComponent(pick.itemId);
      const detail = await ebayBrowseGet(`item/${itemIdEnc}`);
      const searchResolved = resolveAuthenticityGuarantee(
        report.listings.find((l) => l.itemId === pick.itemId) || {},
        { itemLevel: false }
      );
      const detailResolved = resolveAuthenticityGuarantee(detail, { itemLevel: true });
      const legacy = {};
      applyItemDetailAuthenticity(legacy, detail);
      report.itemDetailComparisons.push({
        itemId: pick.itemId,
        searchId: pick.searchId,
        searchStatus: pick.searchAuth,
        detailResolverStatus: detailResolved.authenticityGuaranteeStatus,
        detailAuthenticationStatus:
          detailResolved.authenticityGuaranteeStatus === 'eligible'
            ? 'CONFIRMED_ELIGIBLE'
            : detailResolved.authenticityGuaranteeStatus === 'ineligible'
              ? 'NOT_ELIGIBLE'
              : 'NOT_CONFIRMED',
        improvedToEligible:
          pick.searchAuth !== 'CONFIRMED_ELIGIBLE' &&
          detailResolved.authenticityGuaranteeStatus === 'eligible',
        detailKeys: Object.keys(detail || {}).sort(),
        detailQualifiedPrograms: detail.qualifiedPrograms ?? null,
        detailAuthenticityGuaranteeObject: Boolean(
          detail.authenticityGuarantee &&
            typeof detail.authenticityGuarantee === 'object' &&
            !Array.isArray(detail.authenticityGuarantee)
        ),
      });
    } catch (err) {
      report.itemDetailComparisons.push({
        itemId: pick.itemId,
        searchId: pick.searchId,
        error: String(err.message || err).slice(0, 200),
        status: err.status,
      });
    }
  }

  const normalizedForFilter = report.listings.map((l) => ({
    itemId: l.itemId,
    title: l.title,
    price: l.price,
    authenticationStatus: l.normalizedAuthenticationStatus,
    authenticityGuaranteeStatus:
      l.normalizedAuthenticationStatus === 'CONFIRMED_ELIGIBLE'
        ? 'eligible'
        : l.normalizedAuthenticationStatus === 'NOT_ELIGIBLE'
          ? 'ineligible'
          : 'unknown',
    sellerFeedbackCount: l.seller?.feedbackScore ?? null,
    sellerFeedbackPercent: l.seller?.feedbackPercentage
      ? Number(String(l.seller.feedbackPercentage).replace(/%/g, ''))
      : null,
    condition: l.condition,
    primaryCategoryName: null,
  }));

  const protectedOut = bp.filterListingsByBuyerProtectionMode(
    normalizedForFilter,
    bp.BUYER_PROTECTION_FILTER_MODES.PROTECTED_PICKS
  );
  const reviewedOut = bp.filterListingsByBuyerProtectionMode(
    normalizedForFilter,
    bp.BUYER_PROTECTION_FILTER_MODES.REVIEWED_OPPORTUNITIES
  );
  report.aggregates.protectedPicksCount = protectedOut.items.length;
  report.aggregates.reviewedCount = reviewedOut.items.length;
  report.aggregates.allListingsCount = normalizedForFilter.length;
  report.filterEmptyReasonProtected = protectedOut.emptyReason;

  const improved = report.itemDetailComparisons.filter((r) => r.improvedToEligible);
  report.apiNotes.push(
    `Search summaries inspected: ${report.aggregates.listingsInspected}; item-detail calls: ${pickedForDetail.length}`
  );
  report.apiNotes.push(
    improved.length
      ? `Item-level enrichment upgraded ${improved.length} listing(s) to CONFIRMED_ELIGIBLE`
      : 'Item-level enrichment did not upgrade any sampled listing to CONFIRMED_ELIGIBLE'
  );

  report.finished = new Date().toISOString();
  const json = JSON.stringify(report, null, 2);
  console.log(json);

  if (process.argv.includes('--write-report')) {
    const out = path.join(__dirname, '../../docs/buyer-protection-v1-live-evidence.json');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, json, 'utf8');
    console.error(`Wrote ${out}`);
  }
}

run().catch((err) => {
  console.error(JSON.stringify({ fatal: String(err.message || err), stack: String(err.stack || '').slice(0, 500) }));
  process.exit(1);
});