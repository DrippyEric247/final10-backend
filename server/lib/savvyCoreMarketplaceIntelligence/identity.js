import { nativeClassifyListing, nativeIdentifyProduct } from "../savvyCoreAi/nativeIntelligence.js";

const STYLE_ID_RE = /\b([A-Z]{1,3}\d{3,5}-\d{2,3}|[A-Z]{2}\d{4}-\d{3}|\d{6}-\d{2,3})\b/i;
const STYLE_ID_SPACE_RE = /\b([A-Z]{1,3}\d{3,5}|\d{6})\s+(\d{2,3})\b/i;
const STYLE_ID_COMPACT_RE = /\b([A-Z]{2}\d{7}|\d{9})\b/i;
const SIZE_NUM = "([0-9]{1,2}(?:\\.[05])?)";
const SIZE_RANGE_RE = new RegExp(
  `\\b(?:us\\s*)?(?:men'?s|mens|women'?s|womens|wmns|gs|youth)?\\s*(?:size|sz)?\\s*${SIZE_NUM}\\s*(?:-|–|to)\\s*${SIZE_NUM}\\b`,
  "i"
);
const NON_FOOTWEAR_RE = /\b(deck|skateboard|poster|print|shirt|hoodie|hat|cap|keychain|laces only)\b/i;

export function money(value) {
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/[$,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

function clean(value) {
  if (value == null) return null;
  const text = String(value).replace(/\s+/g, " ").trim();
  return text || null;
}

export function normalizeStyleId(value) {
  const raw = String(value || "").toUpperCase();
  const hyphen = raw.match(STYLE_ID_RE);
  if (hyphen) return hyphen[1].toUpperCase();
  const spaced = raw.match(STYLE_ID_SPACE_RE);
  if (spaced) return `${spaced[1].toUpperCase()}-${spaced[2]}`;
  const compact = raw.match(STYLE_ID_COMPACT_RE);
  if (compact) {
    const token = compact[1].toUpperCase();
    if (/^[A-Z]{2}\d{7}$/.test(token)) return `${token.slice(0, 6)}-${token.slice(6)}`;
    if (/^\d{9}$/.test(token)) return `${token.slice(0, 6)}-${token.slice(6)}`;
  }
  return null;
}

export function extractStyleId(text = "") {
  return normalizeStyleId(text);
}

export function normalizeProductText(value = "") {
  return String(value || "")
    .replace(/\bre\b/gi, "retro")
    .replace(/\bhi\b/gi, "high")
    .replace(/\baj\s*1\b/gi, "jordan 1")
    .replace(/\bx\b/gi, " ")
    .replace(/[^a-z0-9.\s-]/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractSilhouette(text = "") {
  const source = normalizeProductText(text).toLowerCase();
  const high = /\b(high|high top)\b/.test(source);
  const low = /\b(low|low top)\b/.test(source);
  const mid = /\b(mid|mid top)\b/.test(source);
  const hits = [high && "high", low && "low", mid && "mid"].filter(Boolean);
  if (hits.length > 1) return { silhouette: null, silhouetteAmbiguous: true };
  return { silhouette: hits[0] || null, silhouetteAmbiguous: false };
}

export function extractCollab(text = "") {
  const source = String(text || "").toLowerCase();
  if (/\bdior\b/.test(source)) return "dior";
  if (/\btravis\s*scott\b/.test(source)) return "travis scott";
  return null;
}

export function canonicalBrand(brand, title = "") {
  const raw = String(brand || "").toLowerCase();
  const text = String(title || "").toLowerCase();
  if (/\bjordan\b/.test(text) || /jordan/.test(raw)) return "Jordan";
  if (raw) return clean(brand);
  return null;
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

function stripStyleIds(text) {
  return String(text || "")
    .replace(STYLE_ID_RE, " ")
    .replace(STYLE_ID_SPACE_RE, " ")
    .replace(STYLE_ID_COMPACT_RE, " ");
}

function collectSizeHits(text) {
  const source = stripStyleIds(text);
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
    { re: new RegExp(`\\b(?:size|sz)\\s*${SIZE_NUM}(?:\\s*(m|w|y))?\\b`, "gi"), sizeIndex: 1, systemIndex: 2 },
    { re: new RegExp(`\\bus\\s*${SIZE_NUM}\\b`, "gi"), sizeIndex: 1, system: "us" },
    { re: new RegExp(`(?<![0-9.])${SIZE_NUM}\\s*(m|w|y)\\b`, "gi"), sizeIndex: 1, systemIndex: 2 },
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

function sizeFromBlob(text, source) {
  const cleaned = stripStyleIds(text);
  if (SIZE_RANGE_RE.test(cleaned)) {
    return {
      size: null,
      normalizedSize: null,
      sizeSystem: inferSystemFromText(cleaned),
      sizeAmbiguous: true,
      sizeReason: "ambiguous_multi_size",
      sizeSource: source,
    };
  }
  const hits = collectSizeHits(cleaned);
  const uniqueSizes = [...new Set(hits.map((hit) => hit.size))];
  const uniqueSystems = [...new Set(hits.map((hit) => hit.system).filter(Boolean))];
  if (uniqueSizes.length > 1) {
    return {
      size: null,
      normalizedSize: null,
      sizeSystem: uniqueSystems.length === 1 ? uniqueSystems[0] : null,
      sizeAmbiguous: true,
      sizeReason: uniqueSystems.length > 1 ? "ambiguous_dual_size_system" : "ambiguous_multi_size",
      sizeSource: source,
    };
  }
  if (uniqueSizes.length === 1) {
    const hit = hits.find((row) => row.size === uniqueSizes[0]);
    return {
      size: uniqueSizes[0],
      normalizedSize: uniqueSizes[0],
      sizeSystem: hit?.system || inferSystemFromText(cleaned),
      sizeAmbiguous: false,
      sizeReason: "size_confirmed",
      sizeSource: source,
    };
  }
  const bare = String(cleaned).trim().match(new RegExp(`^(?:us\\s*)?${SIZE_NUM}(?:\\s*(m|w|y))?$`, "i"));
  if (bare && source !== "listing_title") {
    return {
      size: bare[1],
      normalizedSize: bare[1],
      sizeSystem: systemFromToken(bare[2]) || inferSystemFromText(cleaned),
      sizeAmbiguous: false,
      sizeReason: "size_confirmed",
      sizeSource: source,
    };
  }
  return null;
}

export function extractSizeEvidence(text = "", explicit = null, aspects = null) {
  const aspectUs = lookupAspect(aspects, ["us shoe size"]);
  const aspectSize = lookupAspect(aspects, ["shoe size", "size", "clothing size"]);
  const explicitSize = clean(explicit);
  const titleEvidence = clean(text) ? sizeFromBlob(String(text), "listing_title") : null;
  const aspectEvidence = aspectUs
    ? sizeFromBlob(aspectUs, "ebay_item_specifics")
    : aspectSize
      ? sizeFromBlob(aspectSize, "ebay_item_specifics")
      : null;
  const explicitEvidence = explicitSize ? sizeFromBlob(explicitSize, "listing_size") : null;

  const confirmed = [aspectEvidence, explicitEvidence, titleEvidence].filter(
    (row) => row && !row.sizeAmbiguous && row.normalizedSize
  );
  const uniqueConfirmed = [...new Set(confirmed.map((row) => row.normalizedSize))];
  if (uniqueConfirmed.length > 1) {
    return {
      size: null,
      normalizedSize: null,
      sizeSystem: confirmed[0]?.sizeSystem || inferSystemFromText(text),
      sizeAmbiguous: true,
      sizeReason: "ambiguous_conflicting_size",
      sizeSource: confirmed.map((row) => row.sizeSource).join("+"),
    };
  }

  for (const evidence of [aspectEvidence, explicitEvidence, titleEvidence]) {
    if (evidence) return evidence;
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

export function normalizeCondition(condition) {
  const raw = String(condition || "").trim();
  if (!raw) return null;
  if (/\bneu mit karton\b/i.test(raw)) return "New with box";
  if (/\bnew with tags\b/i.test(raw)) return "New with tags";
  return raw;
}

function jordanModelNumber(text) {
  const match = String(text || "").match(/\b(?:air\s*)?jordan\s*(\d{1,2})\b|\baj\s*(\d{1,2})\b/i);
  return match ? match[1] || match[2] : null;
}

export function buildSearchQueries(identity = {}) {
  const queries = [];
  if (identity.styleId) queries.push(identity.styleId);
  const modelNumber = jordanModelNumber(`${identity.model || ""} ${identity.title || ""}`);
  if (identity.brand === "Jordan" && modelNumber) {
    queries.push(
      ["Jordan", modelNumber, identity.silhouette, identity.collab].filter(Boolean).join(" ")
    );
  }
  if (identity.searchQuery) queries.push(identity.searchQuery);
  if (identity.title) queries.push(identity.title);
  return [...new Set(queries.map((query) => String(query).replace(/\s+/g, " ").trim()).filter(Boolean))].slice(0, 3);
}

export function extractListingIdentity(listing = {}) {
  const title = String(listing.title || listing.name || "").trim();
  const description = String(listing.shortDescription || listing.description || "").trim();
  const classification = nativeClassifyListing({ title, description });
  const native = nativeIdentifyProduct({ title, query: listing.query || title });
  const aspects = listing.aspects || listing.localizedAspects || null;
  const aspectBrand = lookupAspect(aspects, ["brand"]);
  const aspectModel = lookupAspect(aspects, ["model", "product line"]);
  const aspectShaft = lookupAspect(aspects, ["shoe shaft style", "shaft style"]);
  const styleId = extractStyleId(
    `${title} ${description} ${listing.styleId || ""} ${lookupAspect(aspects, ["style code", "style", "mpn", "manufacturer part number"]) || ""}`
  );
  const sizeEvidence = extractSizeEvidence(`${title} ${description}`, listing.size, aspects);
  const condition = normalizeCondition(listing.condition);
  const brand = canonicalBrand(listing.brand || aspectBrand || native.brand || null, `${title} ${aspectModel || ""}`);
  const silhouetteInfo = extractSilhouette(`${title} ${description} ${aspectModel || ""} ${aspectShaft || ""} ${listing.model || ""}`);
  const collab = extractCollab(`${title} ${description} ${aspectModel || ""} ${listing.brand || ""} ${aspectBrand || ""}`);
  const modelBase = listing.model || aspectModel || native.model || null;
  const silhouetteLabel =
    silhouetteInfo.silhouette === "high" ? "High" : silhouetteInfo.silhouette === "low" ? "Low" : silhouetteInfo.silhouette === "mid" ? "Mid" : null;
  const model =
    native.model && silhouetteLabel && !new RegExp(`\\b${silhouetteLabel}\\b`, "i").test(native.model)
      ? `${native.model} ${silhouetteLabel}`
      : modelBase;
  const identity = {
    title,
    brand,
    model,
    brandSource: listing.brand ? "listing" : aspectBrand ? "ebay_item_specifics" : native.brand ? "listing_title" : null,
    modelSource: listing.model ? "listing" : aspectModel ? "ebay_item_specifics" : native.model ? "listing_title" : null,
    category: native.category || listing.category || null,
    productType: native.productType || null,
    styleId,
    silhouette: silhouetteInfo.silhouette,
    silhouetteAmbiguous: silhouetteInfo.silhouetteAmbiguous,
    collab,
    size: sizeEvidence.size,
    normalizedSize: sizeEvidence.normalizedSize,
    sizeSystem: sizeEvidence.sizeSystem,
    sizeAmbiguous: sizeEvidence.sizeAmbiguous,
    sizeReason: sizeEvidence.sizeReason,
    sizeSource: sizeEvidence.sizeSource,
    condition,
    classification,
    nativeMatchQuality: native.matchQuality || "low",
    searchQuery: null,
  };
  identity.searchQuery = styleId || [brand, model, collab, title].filter(Boolean).join(" ").slice(0, 80);
  identity.searchQueries = buildSearchQueries(identity);
  return identity;
}

export function isExcludedListing(identity) {
  const labels = identity?.classification?.labels || [];
  return Boolean(
    identity?.classification?.accessory ||
      identity?.classification?.replica ||
      identity?.classification?.parts ||
      labels.includes("accessory") ||
      labels.includes("replica") ||
      labels.includes("parts") ||
      NON_FOOTWEAR_RE.test(identity?.title || "")
  );
}

export function isComparableNewCondition(condition) {
  const raw = String(normalizeCondition(condition) || "").toLowerCase();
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
