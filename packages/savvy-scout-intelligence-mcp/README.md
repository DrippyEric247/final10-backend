# Savvy Scout Intelligence MCP (local)

Read-only MCP server for **Cursor** — returns evidence-backed `DealIntelligence` reports.  
**Does not** write to production MongoDB or enable market workers.

## Setup

```bash
cd packages/savvy-scout-intelligence-mcp
npm install
npm test
npm run examples
```

Reports stage to `staging/savvy-scout-intelligence/` at repo root (JSON + Markdown).

## Cursor `mcp.json` snippet

```json
{
  "mcpServers": {
    "savvy-scout-intelligence": {
      "command": "node",
      "args": ["C:/Users/ericv/final10-beta-market-v1/packages/savvy-scout-intelligence-mcp/src/server.js"]
    }
  }
}
```

## Tools

- `research_listing` / `generate_intelligence_report`
- `match_product_identity`
- `compare_market_values`
- `inspect_seller_evidence`
- `evaluate_total_cost`
- `assess_deal_rarity`

Use `fixtureKey: "ps5"` or `"watch"` for synthetic examples.

## Future beta integration

1. Export pure `@savvy/core/intelligence` to Final10 client.  
2. Add server bridge calling existing `savvyMarket` services with **live** providers when `SAVVY_MARKET_DISCOVERY_ENABLED` + authorized keys.  
3. Wire Scout Deal Cards to `/api/savvy-market` job results — **not** automatic from local Cursor MCP.