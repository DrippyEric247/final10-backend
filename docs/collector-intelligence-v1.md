# Collector Intelligence V1

Collector Intelligence extends Savvy Scout Market Discovery. It does not replace the shared market store, seller-trust engines, or the Savvy Evidence Standard.

Live discovery stays off until a permitted sold-comps provider is connected. Fixture output is labeled `liveMarketDiscovery: false`.

## Where it sits

```text
Market Discovery search
  MarketSearchDemand          aggregated search counts, no user ids
  MarketEntity / Observation  verified asking prices and current bids
  listingRanking trust        seller trust and authenticity evidence
        |
        v
collectorIntelligence
  product identity
  demand evidence
  collector record
  Best Move gates
  discovery modes
```

Public route: `POST /api/savvy-market/collector/discover`

The route is behind the existing Market Discovery flag and auth limiter. It does not accept caller-supplied listings and does not load fixtures. With no sold-comps provider it returns an empty set and the source list below.

Beta sample route: `GET /api/savvy-market/admin/collector/sample`

That route uses an in-memory fixture store. It does not write mock sales into MongoDB.

Records that do get saved use `MarketCollectorRecord` on the shared market store. `liveMarketDiscovery` cannot be stored as true. Fixture records are rejected by the Mongo store and can only be held in the in-memory sample store.

## Evidence rules

Verified signals keep their source, provider, and time.

| Signal | Verified when | If missing |
| --- | --- | --- |
| Aggregated search | Count comes from `savvy_market_search_demand` | Unavailable. A single user is never stored. |
| Sold comparable | Source URL, provider, time, and positive price | Unavailable. Asking prices are not converted into sales. |
| Asking price | Same price fields as Market Discovery | Not used as a Best Move market value. |
| Watch or bid activity | Provider sends a count, including zero, with `observed: true` | Unavailable. Blank is not zero. |
| Public discussion | HTTPS citation, provider, and time | Unavailable. Pages are not scraped. |
| Scarcity | Source gives a population or print run | Unavailable. The word "rare" is ignored. |
| Price history | Same bar as a verified price point | No trend is invented. |

Estimates are retained only as withheld notes. They never become a high-confidence Best Move.

The existing market-hit validator still rejects `sold_price` for Browse-style research. Collector sold comps stay on the collector record and are not written as asking-price snapshots.

## Identity

Titles are parsed into category, brand, model, release, variant, edition, condition, and identifiers for:

trading cards, sneakers, watches, retro gaming, electronics, fashion, automotive collectibles, coins, comics, and memorabilia.

A category keyword or mixed lot without a model stays `generic` and cannot be a Best Move.

## Best Move gates

A high-confidence Best Move needs all of the following:

- Exact product identity
- Verified collector demand
- At least two verified sold comps
- Total cost = price + stated shipping + stated fees
- Seller trust `safeToRecommend` from the existing trust engine
- Fresh evidence, 14 days for high confidence
- Authenticity evidence for cards, sneakers, watches, memorabilia, coins, and comics

Wholesale lots are held back unless verified demand, sold comps, and seller trust all pass. They are not banned outright.

A risky seller or a missing sold sample cannot be promoted by a low asking price.

## Discovery modes

- Trending Collector Hunts: verified aggregate search counts rose across two snapshots
- Undervalued Collectibles: total cost is at least 8% under the verified sold median
- Low-Competition Auctions: observed bid count of 3 or fewer, plus verified demand
- Emerging Collector Markets: exact identity, demand or a cited discussion, and no sold sample yet. These are watches, not Best Moves
- Personalized Collector Finds: explicit category and brand preferences first, then at most two qualified items outside those interests

If a mode has no qualifying item, the result is empty. Low-priced leftovers are not substituted.

## Data still required

Connected now:

- Aggregated Market Discovery search counts
- Existing seller-trust and authenticity-guarantee fields
- Verified asking prices, which stay asking prices

Needed before any result can be called a live discovery:

- A licensed completed-sales feed
- Watch and bid counts on the listing payload
- Population or print-run sources
- Category sold feeds for cards, sneakers, watches, games, coins, comics, and memorabilia
- Licensed discussion citations

Not permitted: invented sales, treating a removed listing as sold, scraping login-walled pages, storing individual search history, or changing subscription, reward, and economy rules.
