# Buyer Protection V1 — Live eBay Evidence Report

**Worktree:** `final10-beta-market-v1`  
**Probe run:** 2026-12-16 (production Browse API, local credentials via `FINAL10_EBAY_ENV`)  
**Raw artifact:** `docs/buyer-protection-v1-live-evidence.json`  
**Fix applied after probe:** bounded `getItem` enrichment for **Protected Picks** search (`ebayAuthenticationEnrich.js` + `/api/ebay/search?buyerProtectionMode=protected_picks`).

---

## Scope

| Category | Query |
|----------|--------|
| Sneakers | Air Jordan 4 men's size 10; Air Jordan 11 men's size 10; Nike Dunk Low men's size 10 |
| Watches | Seiko men's watches; Invicta men's watches; Rolex Submariner |

**8 listings per query → 48 real listings inspected** (no fixtures).  
**6 bounded `getItem` calls** for item-level comparison (not full catalog fan-out).

---

## Aggregate counts (search-level, before enrichment)

| Metric | Count |
|--------|------:|
| Listings inspected | **48** |
| **CONFIRMED_ELIGIBLE** (search payload alone) | **0** |
| **NOT_ELIGIBLE** (explicit program list without AG) | **0** |
| **NOT_CONFIRMED** | **48** |
| Elevated / high-concern Scout risk | **0** |

Protected Picks on **search-only** data correctly showed **0** results with empty copy:  
*"No listings with confirmed eBay Authenticity Guarantee eligibility in this search…"*

Reviewed Opportunities: **48/48** (no high-concern titles in this sample).  
All Listings: **48/48**.

---

## What eBay actually returned (item_summary/search)

Observed on sampled keys across sneaker/watch searches:

- **Always present:** `itemId`, `title`, `itemWebUrl`, `price`, `condition`, `conditionId`, `seller` (incl. `feedbackScore`, `feedbackPercentage`), `shippingOptions` (cost + type), `categories` / `leafCategoryIds`, `buyingOptions`, `image`, `itemLocation`, dates, `topRatedBuyingExperience`.
- **Usually absent on search:** `qualifiedPrograms`, `authenticityGuarantee`, `addOnServices`.
- **Sometimes present:** `itemGroupHref` / `itemGroupType` (grouped variant rows → resolver stays **NOT_CONFIRMED** until item-level).
- **Never observed on search in this run:** non-null `qualifiedPrograms` on any of 48 rows.

**Conclusion:** Authentication eligibility **cannot** be confirmed from Browse **search** alone for this app/token; behavior is correct (NOT_CONFIRMED, not ineligible).

---

## Item-level enrichment (getItem)

Of **6** sampled listings:

| Outcome | Count |
|---------|------:|
| Upgraded to **CONFIRMED_ELIGIBLE** | **2** |
| Stayed **NOT_CONFIRMED** | **4** |

Example upgrade (Jordan 4): search had no program fields; `getItem` returned `authenticityGuarantee` object **and** `qualifiedPrograms: ["AUTHENTICITY_GUARANTEE"]`.

**Post-fix live check** (Nike Dunk Low × 8, bounded enrich max 8): **0 → 2** CONFIRMED_ELIGIBLE (`stats.upgraded: 2`, 8 getItem calls).

**Recommendation (implemented):** When UI mode is **Protected Picks**, `/api/ebay/search` runs bounded enrichment (`EBAY_AUTH_ENRICH_MAX`, default 6 prod / 10 dev) before slimming payloads.

---

## Scout estimates vs API (this sample)

| Signal | Source |
|--------|--------|
| `authentication_not_confirmed` on sneaker/watch rows | Scout (API lacked AG fields on search) |
| Low/high price vs comps | *Not triggered* — no market comp enrichment in probe |
| Replica / high-concern | **0** hits (no replica language in top results) |
| Rolex brand in title | **Did not** auto-confirm AG (all NOT_CONFIRMED at search) |

No authenticity claims were made from images. Seller usernames are omitted from this report; feedback **counts/percentages** are in the JSON artifact only.

---

## OAuth / rate limits

Token acquisition logged `invalid_scope` for `buy.buy.browse` / `buy.item.feed`, then succeeded with broad `api_scope`. No HTTP 429 during probe; staggered delays used on enrich (280–500 ms).

---

## UI verification

- **Automated:** Scout Card + buyer-protection unit tests (48) cover chip/back copy, filter semantics, Best Move gates.
- **Manual browser pass:** Not run against full local stack in this session (client `.env` expects API on `:5000`). **Operator checklist before beta deploy:** Quick Snipes sneaker hunt → Protected Picks → confirm non-empty when enrich upgrades rows; flip card at **390px** width; View Deal opens `itemWebUrl` from payload.

---

## Bugs found and fixes

| Issue | Fix |
|-------|-----|
| Protected Picks empty on live sneaker searches despite AG-eligible listings | Bounded `enrichAuthenticationFromItemDetail` + `buyerProtectionMode=protected_picks` on search; Quick Snipes passes mode when Protected Picks active |
| `buyerProtectionActive` referenced before init in LocalDeals | Moved `useMemo` above `useEbayListings` |

---

## API integration check (post-fix)

`GET /api/ebay/search?q=Nike+Dunk+Low+men+size+10&limit=8&buyerProtectionMode=protected_picks` (local beta server):

- **8** listings returned after enrich
- **2** with `authenticationStatus: CONFIRMED_ELIGIBLE`
- Response `authenticationEnrich`: `{ enriched: 8, attempted: 8, upgraded: 2 }`

## Regression (post-fix)

- Server: buyerProtectionV1 + ebayAuthenticityGuarantee + **ebayAuthenticationEnrich** — **13/13 pass**
- Client: buyerProtection + Scout Cards — **48/48 pass**
- Client production build — **pass**

## Known limitation (not blocking Quick Snipes)

**Product Feed** applies buyer-protection **client-side only** on its existing pool (no eBay search enrich). Protected Picks there may stay sparse until feed sourcing wires `buyerProtectionMode=protected_picks` on eBay-backed fetches.