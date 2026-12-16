#!/usr/bin/env node
/**
 * Savvy Scout Intelligence MCP — stdio, read-only, local staging only.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { toolHandlers } from "./orchestrator.js";
import { STAGING_DIR } from "./config.js";

const listingSchema = z
  .object({
    title: z.string().min(3),
    price: z.number().nonnegative().optional(),
    currency: z.string().optional(),
    sourceUrl: z.string().url().optional(),
    imageUrl: z.string().url().optional(),
    condition: z.string().optional(),
    shippingCost: z.number().nullable().optional(),
    fees: z.number().nullable().optional(),
    feesStated: z.boolean().optional(),
  })
  .passthrough();

function jsonContent(data) {
  return {
    content: [
      { type: "text", text: JSON.stringify(data, null, 2) },
      ...(data.reportMarkdown
        ? [{ type: "text", text: data.reportMarkdown }]
        : []),
    ],
  };
}

const server = new McpServer({
  name: "savvy-scout-intelligence",
  version: "0.1.0",
});

server.tool(
  "research_listing",
  "Build a full DealIntelligence report for a listing (fixture or supplied evidence). No production DB writes.",
  {
    listing: listingSchema.optional(),
    listingUrl: z.string().url().optional(),
    fixtureKey: z.enum(["ps5", "watch"]).optional(),
    dataOrigin: z.string().optional(),
    signals: z.array(z.record(z.unknown())).optional(),
    stageReport: z.boolean().optional(),
  },
  async (args) => jsonContent(await toolHandlers.research_listing(args))
);

server.tool(
  "match_product_identity",
  "Match listing title to brand/model/specs with confidence.",
  { title: z.string().optional(), listing: listingSchema.optional() },
  async (args) => jsonContent(await toolHandlers.match_product_identity(args))
);

server.tool(
  "compare_market_values",
  "Summarize verified sold comparables from supplied signals only.",
  {
    listing: listingSchema,
    signals: z.array(z.record(z.unknown())).default([]),
    allowFixtures: z.boolean().optional(),
  },
  async (args) => jsonContent(await toolHandlers.compare_market_values(args))
);

server.tool(
  "inspect_seller_evidence",
  "Seller trust heuristics and warnings from listing metadata.",
  { listing: listingSchema },
  async (args) => jsonContent(await toolHandlers.inspect_seller_evidence(args))
);

server.tool(
  "evaluate_total_cost",
  "Compute disclosed total cost; flags incomplete shipping/fees.",
  { listing: listingSchema },
  async (args) => jsonContent(await toolHandlers.evaluate_total_cost(args))
);

server.tool(
  "assess_deal_rarity",
  "Score rarity tier with evidence caps (Common→Mythic).",
  {
    evidenceConfidence: z.string().optional(),
    hasVerifiedSold: z.boolean().optional(),
    priceAdvantagePct: z.number().nullable().optional(),
    sellerTrustIndex: z.number().optional(),
    conditionScore: z.number().optional(),
    competitionScore: z.number().optional(),
    identityMatch: z.number().optional(),
    claimedRetailInflation: z.boolean().optional(),
  },
  async (args) => jsonContent(await toolHandlers.assess_deal_rarity(args))
);

server.tool(
  "generate_intelligence_report",
  "Alias for full pipeline: agents + validator + markdown + optional staging.",
  {
    fixtureKey: z.enum(["ps5", "watch"]).optional(),
    listing: listingSchema.optional(),
    signals: z.array(z.record(z.unknown())).optional(),
    dataOrigin: z.string().optional(),
    stageReport: z.boolean().optional(),
  },
  async (args) => jsonContent(await toolHandlers.generate_intelligence_report(args))
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`[savvy-scout-intelligence-mcp] ready staging=${STAGING_DIR}`);