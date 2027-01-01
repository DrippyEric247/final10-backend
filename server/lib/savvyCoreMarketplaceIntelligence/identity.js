import { nativeClassifyListing, nativeIdentifyProduct } from "../savvyCoreAi/nativeIntelligence.js";

const STYLE_ID_RE = /\b([A-Z]{1,3}\d{3,5}-\d{2,3}|[A-Z]{2}\d{4}-\d{3}|\d{6}-\d{2,3})\b/i;
const SIZE_NUM = "([0-9]{1,2}(?:\\.[05])?)";
const SIZE_RANGE_RE = new RegExp(
  `\\b(?:us\\s*)?(?:men'?s|mens|women'?s|womens|wmns|gs|youth)?\\s*(?:size|sz)?\\s*${SIZE_NUM}\\s*(?:-|–|to)\\s*${SIZE_NUM}\\b`,
  "i"
);

export function money(value) {
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/[$,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function extractStyleId(text = "") {
  const match = String(text || "").toUpperCase().match(STYLE_ID_RE);
  return match ? match[1].toUpperCase() : null;
}

function clean(value) {
  if (value == null) return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  return text || null;
}

function systemFromToken(token) {
  const raw = String(token || "").toLowerCase().replace(/['’]/g, "");
  if (/^(mens|m|men)$/.test(raw)) return "mens";
  if (/^(womens|wmns|w|women)$/.test(raw)) return "womens";
  if (/^(gs|ps|td|youth|y|kids|kid)$/.test(raw) || raw === "grade school") return "youth";
  return null;
}

export function aspectRows(aspects) {
  if (Array.isArray(aspects)) {
    return aspects
      .map((row) => ({
        name: clean(row?.name || row?.localizedName),
        value: clean(
          row?.value ||
            (Array.isArray(row?.values) ? row.values.map((entry) => entry?.value || entry).filter(Boolean).join(", ") : null)
        ),
      }))
      .filter((row) => row.name && row.value);
  }
  if (aspects && typeof aspects === "object") {
    return Object.entries(aspects)
      .map(([name, value]) => ({ name: clean(name), value: clean(value) }))
      .filter((row) => row.name && row.value);
  }
  return [];
}

export function lookupAspect(aspects, names) {
  const rows = aspectRows(aspects);
  const wanted = names.map((name) => name.toLowerCase());
  for (const row of rows) {
    if (wanted.includes(row.name.toLowerCase())) return row.value;
  }
  return null;
}

function collectSizeHits(text) {
  const source = String(text || "");
  const hits = [];
  const patterns = [
    {
      re: new RegExp(
        `\\b(men'?s|mens|wmns|women'?s|womens|gs|grade school|ps|td|youth)\\s*(?:us\\s*)?(?:size|sz)?\\s*${SIZE_NUM}\\b`,
        "gi"
      ),
      systemIndex: 1,
      sizeIndex: 2,
    },
    { re: new RegExp(`\\b(?:size|sz)\\s*${SIZE_NUM}\\b`, "gi"), sizeIndex: 1 },
    { re: new RegExp(`\\bus\\s*${SIZE_NUM}\\b`, "gi"), sizeIndex: 1, system: "us" },
    { re: new RegExp(`\\b${SIZE_NUM}\\s*(m|w|y)\\b`, "gi"), sizeIndex: 1, systemIndex: 2 },
  ];
  for (const pattern of patterns) {
    for (const match of source.matchAll(pattern.re)) {
      const size = match[pattern.sizeIndex];
      if (!size) continue;
      hits.push({
        size,
        system: pattern.system || systemFromToken(match[pattern.systemIndex]) || inferSystemFromText(source),
      });
    }
  }
  return hits;
}

function inferSystemFromText(text) {
  const source = String(text || "").toLowerCase();
  if (/\b(women'?s|womens|wmns)\b/.test(source) && !/\b(men'?s|mens)\b/.test(source)) return "womens";
  if (/\b(gs|grade school|youth|kids?|ps|td)\b/.test(source)) return "youth";
  if (/\b(men'?s|mens)\b/.test(source)) return "mens";
  return null;
}

export function extractSizeEvidence(text = "", explicit = null, aspects = null) {
  const aspectSize =
    lookupAspect(aspects, ["us shoe size", "shoe size", "size", "clothing size"]) || null;
  const explicitSize = clean(explicit);
  const blobs = [
    aspectSize ? { text: aspectSize, source: "ebay_item_specifics" } : null,
    explicitSize ? { text: explicitSize, source: "listing_size" } : null,
    clean(text) ? { text: String(text), source: "listing_title" } : null,
  ].filter(Boolean);

  for (const blob of blobs) {
    if (SIZE_RANGE_RE.test(blob.text)) {
      return {
        size: null,
        normalizedSize: null,
        sizeSystem: inferSystemFromText(blob.text),
        sizeAmbiguous: true,
        sizeReason: "ambiguous_multi_size",
        sizeSource: blob.source,
      };
    }
    const hits = collectSizeHits(blob.text);
    const uniqueSizes = [...new Set(hits.map((hit) => hit.size))];
    const uniqueSystems = [...new Set(hits.map((hit) => hit.system).filter(Boolean))];
    if (uniqueSizes.length > 1) {
      return {
        size: null,
        normalizedSize: null,
        sizeSystem: uniqueSystems.length === 1 ? uniqueSystems[0] : null,
        sizeAmbiguous: true,
        sizeReason: uniqueSystems.length > 1 ? "ambiguous_dual_size_system" : "ambiguous_multi_size",
        sizeSource: blob.source,
      };
    }
    if (uniqueSizes.length === 1) {
      const hit = hits.find((row) => row.size === uniqueSizes[0]);
      return {
        size: uniqueSizes[0],
        normalizedSize: uniqueSizes[0],
        sizeSystem: hit?.system || inferSystemFromText(blob.text),
        sizeAmbiguous: false,
        sizeReason: "size_confirmed",
        sizeSource: blob.source,
      };
    }
    const bare = String(blob.text).trim().match(new RegExp(`^(?:us\\s*)?${SIZE_NUM}$`, "i"));
    if (bare && blob.source !== "listing_title") {
      return {
        size: bare[1],
        normalizedSize: bare[1],
        sizeSystem: inferSystemFromText(blob.text),
        sizeAmbiguous: false,
        sizeReason: "size_confirmed",
        sizeSource: blob.source,
      };
    }
  }

  return {
    size: null,
    normalizedSize: null,
    sizeSystem: inferSystemFromText(text),
    sizeAmbiguous: false,
    sizeReason: "size_missing",
    sizeSource: null,
  };
}

export function extractSize(text = "", explicit = null) {
  const evidence = extractSizeEvidence(text, explicit);
  return evidence.sizeAmbiguous ? null : evidence.size;
}

export function normalizeSize(value) {
  const raw = String(value || "").trim().toLowerCase().replace(/^us\s*/, "");
  if (!raw) return null;
  const num = raw.match(/^([0-9]{1,2}(?:\.[05])?)/);
  return num ? num[1] : raw;
}

export function parseVariantSize(value) {
  const raw = String(value || "").trim();
  const normalizedSize = normalizeSize(raw);
  let sizeSystem = null;
  if (/\b(w|wmns|women)/i.test(raw)) sizeSystem = "womens";
  else if (/\b(y|gs|youth|ps|td)\b/i.test(raw)) sizeSystem = "youth";
  else if (/\b(m|men)/i.test(raw)) sizeSystem = "mens";
  return { raw, normalizedSize, sizeSystem };
}

export function extractListingIdentity(listing = {}) {
  const title = String(listing.title || listing.name || "").trim();
  const description = String(listing.shortDescription || listing.description || "").trim();
  const classification = nativeClassifyListing({ title, description });
  const native = nativeIdentifyProduct({ title, query: listing.query || title });
  const aspects = listing.aspects || listing.localizedAspects || null;
  const aspectBrand = lookupAspect(aspects, ["brand"]);
  const aspectModel = lookupAspect(aspects, ["model", "product line"]);
  const styleId = extractStyleId(`${title} ${description} ${listing.styleId || ""} ${lookupAspect(aspects, ["style", "mpn", "manufacturer part number"]) || ""}`);
  const sizeEvidence = extractSizeEvidence(`${title} ${description}`, listing.size, aspects);
  const condition = String(listing.condition || "").trim() || null;
  const brand = listing.brand || aspectBrand || native.brand || null;
  const model = listing.model || aspectModel || native.model || null;
  return {
    title,
    brand,
    model,
    brandSource: listing.brand ? "listing" : aspectBrand ? "ebay_item_specifics" : native.brand ? "listing_title" : null,
    modelSource: listing.model ? "listing" : aspectModel ? "ebay_item_specifics" : native.model ? "listing_title" : null,
    category: native.category || listing.category || null,
    productType: native.productType || null,
    styleId,
    size: sizeEvidence.size,
    normalizedSize: sizeEvidence.normalizedSize,
    sizeSystem: sizeEvidence.sizeSystem,
    sizeAmbiguous: sizeEvidence.sizeAmbiguous,
    sizeReason: sizeEvidence.sizeReason,
    sizeSource: sizeEvidence.sizeSource,
    condition,
    classification,
    nativeMatchQuality: native.matchQuality || "low",
    searchQuery: styleId || [brand, model, title].filter(Boolean).join(" ").slice(0, 80),
  };
}

export function isExcludedListing(identity) {
  const labels = identity?.classification?.labels || [];
  return Boolean(
    identity?.classification?.accessory ||
      identity?.classification?.replica ||
      identity?.classification?.parts ||
      labels.includes("accessory") ||
      labels.includes("replica") ||
      labels.includes("parts")
  );
}

export function isComparableNewCondition(condition) {
  const raw = String(condition || "").toLowerCase();
  if (!raw) return false;
  if (/\b(pre-?owned|used|worn|for parts)\b/.test(raw) && !/\b(new with|brand new|deadstock)\b/.test(raw)) {
    return false;
  }
  return /\b(new|deadstock|brand new|new with)\b/.test(raw);
}

export function isAuctionListing(listing = {}) {
  if (listing.isAuction === true || listing.isCurrentBid === true) return true;
  const options = Array.isArray(listing.buyingOptions) ? listing.buyingOptions : [];
  return options.map((value) => String(value).toUpperCase()).includes("AUCTION");
}
