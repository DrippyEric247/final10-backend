import { extractStyleId, parseVariantSize } from "./identity.js";

function tokens(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9.\s-]/g, " ")
    .split(/\s+/)
    .filter((token) => token.length > 1);
}

function overlapScore(a, b) {
  const left = new Set(tokens(a));
  const right = tokens(b);
  if (!left.size || !right.length) return 0;
  const hits = right.filter((token) => left.has(token)).length;
  return hits / Math.max(left.size, right.length);
}

export function scoreProductCandidate(identity, product = {}) {
  const reasons = [];
  let score = 0;
  const productStyle = String(product.styleId || "").toUpperCase();
  if (identity.styleId && productStyle && identity.styleId === productStyle) {
    score += 60;
    reasons.push("style_id_exact");
  } else if (identity.styleId && productStyle && identity.styleId !== productStyle) {
    return { score: 0, reasons: ["style_id_mismatch"], rejected: true };
  }

  if (identity.brand && product.brand && String(identity.brand).toLowerCase() === String(product.brand).toLowerCase()) {
    score += 15;
    reasons.push("brand_match");
  }

  const titleScore = overlapScore(identity.title, product.title || product.name || "");
  score += Math.round(titleScore * 25);
  if (titleScore >= 0.35) reasons.push("title_overlap");

  if (identity.model && String(product.title || "").toLowerCase().includes(String(identity.model).toLowerCase().replace("air ", ""))) {
    score += 10;
    reasons.push("model_in_title");
  }

  return { score, reasons, rejected: false };
}

export function pickBestProduct(identity, products = []) {
  const ranked = (Array.isArray(products) ? products : [])
    .map((product) => ({ product, ...scoreProductCandidate(identity, product) }))
    .filter((row) => !row.rejected)
    .sort((a, b) => b.score - a.score);

  const best = ranked[0] || null;
  const runnerUp = ranked[1] || null;
  if (!best) {
    return { matched: false, confidence: "none", reason: "no_candidate", product: null, score: 0 };
  }
  if (identity.styleId && best.reasons.includes("style_id_exact") && best.score >= 60) {
    return { matched: true, confidence: "high", reason: "style_id_exact", product: best.product, score: best.score };
  }
  if (best.score >= 45 && (!runnerUp || best.score - runnerUp.score >= 8)) {
    return { matched: true, confidence: best.score >= 60 ? "high" : "medium", reason: "scored_match", product: best.product, score: best.score };
  }
  return {
    matched: false,
    confidence: "uncertain",
    reason: "uncertain_match",
    product: null,
    score: best.score,
    closestTitle: best.product?.title || null,
  };
}

function specifiedSystem(value) {
  return value === "mens" || value === "womens" || value === "youth" ? value : null;
}

export function pickVariant(identity, variants = []) {
  const rows = Array.isArray(variants) ? variants : [];
  if (!rows.length) return { matched: false, reason: "no_variants", variant: null };
  if (identity.sizeAmbiguous) {
    return { matched: false, reason: identity.sizeReason || "size_ambiguous", variant: null };
  }
  if (!identity.normalizedSize) {
    const sneaker = identity.category === "sneakers" || identity.productType === "sneaker";
    if (!sneaker && rows.length === 1) {
      return { matched: true, reason: "single_variant", variant: rows[0], sizeExact: false };
    }
    return { matched: false, reason: "size_required", variant: null };
  }

  const wantedSystem = specifiedSystem(identity.sizeSystem);
  const sized = rows
    .map((variant) => ({ variant, parsed: parseVariantSize(variant.variantValue || variant.size) }))
    .filter((row) => row.parsed.normalizedSize === identity.normalizedSize);

  if (!sized.length) return { matched: false, reason: "size_mismatch", variant: null };

  const compatible = sized.filter((row) => {
    const variantSystem = specifiedSystem(row.parsed.sizeSystem);
    if (wantedSystem && variantSystem && wantedSystem !== variantSystem) return false;
    if (wantedSystem === "womens" && !variantSystem) return false;
    if (wantedSystem === "youth" && !variantSystem) return false;
    return true;
  });

  if (!compatible.length) {
    return { matched: false, reason: "size_system_unconfirmed", variant: null };
  }
  if (compatible.length > 1) {
    const systems = new Set(compatible.map((row) => specifiedSystem(row.parsed.sizeSystem) || "unspecified"));
    if (systems.size > 1 || !wantedSystem) {
      return { matched: false, reason: "size_system_unconfirmed", variant: null };
    }
  }

  return { matched: true, reason: "size_exact", variant: compatible[0].variant, sizeExact: true };
}

export function rejectReasonForListing(identity) {
  if (identity?.classification?.replica) return "replica_excluded";
  if (identity?.classification?.accessory) return "accessory_excluded";
  if (identity?.classification?.parts) return "incomplete_or_parts_excluded";
  return null;
}

export function candidateStyleId(product = {}) {
  return extractStyleId(product.styleId || product.title || "") || (product.styleId ? String(product.styleId).toUpperCase() : null);
}
