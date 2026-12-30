import { nativeClassifyListing, nativeIdentifyProduct } from "../savvyCoreAi/nativeIntelligence.js";

const STYLE_ID_RE = /\b([A-Z]{1,3}\d{3,5}-\d{2,3}|[A-Z]{2}\d{4}-\d{3}|\d{6}-\d{2,3})\b/i;
const SIZE_RE = /\b(?:size|sz|us)\s*([0-9]{1,2}(?:\.[05])?)\b|\b([0-9]{1,2}(?:\.[05])?)\s*(?:m|w|us|y)\b/i;

export function money(value) {
  if (value == null || value === "") return null;
  const n = Number(String(value).replace(/[$,]/g, ""));
  return Number.isFinite(n) ? n : null;
}

export function extractStyleId(text = "") {
  const match = String(text || "").toUpperCase().match(STYLE_ID_RE);
  return match ? match[1].toUpperCase() : null;
}

export function extractSize(text = "", explicit = null) {
  if (explicit != null && String(explicit).trim()) return String(explicit).trim();
  const match = String(text || "").match(SIZE_RE);
  return match ? (match[1] || match[2] || null) : null;
}

export function normalizeSize(value) {
  const raw = String(value || "").trim().toLowerCase().replace(/^us\s*/, "");
  if (!raw) return null;
  const num = raw.match(/^([0-9]{1,2}(?:\.[05])?)/);
  return num ? num[1] : raw;
}

export function extractListingIdentity(listing = {}) {
  const title = String(listing.title || listing.name || "").trim();
  const description = String(listing.shortDescription || listing.description || "").trim();
  const classification = nativeClassifyListing({ title, description });
  const native = nativeIdentifyProduct({ title, query: listing.query || title });
  const styleId = extractStyleId(`${title} ${description} ${listing.styleId || ""}`);
  const size = extractSize(`${title} ${description}`, listing.size);
  const condition = String(listing.condition || "").trim() || null;
  return {
    title,
    brand: listing.brand || native.brand || null,
    model: native.model || null,
    category: native.category || listing.category || null,
    productType: native.productType || null,
    styleId,
    size,
    normalizedSize: normalizeSize(size),
    condition,
    classification,
    nativeMatchQuality: native.matchQuality || "low",
    searchQuery: styleId || [native.brand, native.model, title].filter(Boolean).join(" ").slice(0, 80),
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
