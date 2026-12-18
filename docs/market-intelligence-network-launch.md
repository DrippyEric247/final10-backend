# Savvy Scout Market Intelligence Network (launch posture)

Final10 remains the proving ground; the network lives in **Savvy Core** (`packages/savvy-core/src/intelligence`) and the shared market store (`server/services/savvyMarket`).

## Customer-facing lanes

| Lane | Role |
| --- | --- |
| **Buy It Now / Auctions** | Primary, reliable live Browse discovery. No exclusion for missing Scout sold-comps research. |
| **Best Move (Beta)** | Experimental recommendations with visible Beta badge; evidence gates unchanged. |
| **Savvy Deal Packs** | Unchanged — sealed packs, openings, Deal Cards. |

## Background network (non-blocking)

Live eBay Browse search calls `scheduleMarketplaceDiscoveryObserve` in `discoveryObserver.js`:

- Aggregated search demand (`recordDemand`) — no per-user ids stored in this path.
- Product identity hints from result titles (collector identity parser).
- Research jobs queued when stale (`createJob` + worker queue); **search responses are never awaited**.

Enable observation: beta / non-production by default; set `SAVVY_MARKET_NETWORK_OBSERVE=false` to disable.

Worker still requires `SAVVY_MARKET_DISCOVERY_ENABLED` + `SAVVY_MARKET_DISCOVERY_WORKER`.

## Progressive Deal Card rollout

`networkRollout.js` defines capability flags and validation thresholds. Public layers default to **basic listing + buyer protection**; verified value, savings, coupon, resell, trends, and purchase recommendations require env flags and evidence counts.

Deal Cards attach `progressiveRollout` from `listingToDealIntelligence.js`.

## Unfinished work

Research Market UI, collector live sold-comps providers, coupon live ingest, and alert signal cron remain in the codebase — isolated behind existing feature flags, not deleted.