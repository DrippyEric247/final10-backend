# Savvy Scout Intelligence MCP + Scout Deal Cards V1

## Architecture

```text
Cursor (MCP client)
  └─ @savvy/scout-intelligence-mcp (stdio, read-only)
        ├─ Market Evidence Agent
        ├─ Product & Long-Term Value Agent
        └─ Evidence Validator
              └─ @savvy/core/intelligence (shared schema, rarity, reports)

Final10 client prototype (/scout-cards-prototype)
  └─ DealIntelligence fixtures → ScoutDealCard / SavvyDealPack

Future beta (not wired in V1):
  server/services/savvyMarket/* → live providers when flags + keys enabled
```

## Local setup

1. `cd packages/savvy-scout-intelligence-mcp && npm install && npm test`
2. Add MCP server to Cursor per `packages/savvy-scout-intelligence-mcp/README.md`
3. `npm run examples` — writes PS5 + watch reports to `staging/savvy-scout-intelligence/`
4. `cd client && npm start` → `/scout-cards-prototype`

## Isolation

- No production MongoDB writes from MCP.
- `SAVVY_MARKET_DISCOVERY_WORKER` / `SCHEDULER` remain off unless separately authorized.
- Synthetic data labeled `dataOrigin: synthetic_fixture`.

## Beta release plan (after owner approval)

1. **Savvy Core** — publish `@savvy/core/intelligence` to client (already imported in prototype).
2. **Server bridge** — thin adapter from `buildComparison` / `discoverCollectorMoves` to `DealIntelligence` JSON (read-only API tools).
3. **Optional** — deploy MCP only on developer machines; do not expose on public internet without auth.
4. **Scout Cards** — gate route behind feature flag; connect to real listings only after intelligence API is live.
5. **No** merge to `main` until intelligence evidence standard is signed off.