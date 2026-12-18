const RULES = [
  { re: /\bplaystation\s*5\b|\bps5\b/i, brand: "Sony", model: "PlayStation 5", category: "electronics" },
  { re: /\brolex\s+submariner\b/i, brand: "Rolex", model: "Submariner", category: "watches" },
  { re: /\b126610ln\b/i, brand: "Rolex", model: "Submariner Date 126610LN", category: "watches" },
  { re: /\bcfi-\d+/i, brand: "Sony", model: "PlayStation console", category: "electronics" },
];

export function matchProductIdentity(title = "") {
  const raw = String(title || "").trim();
  if (raw.length < 3) {
    return {
      matchQuality: "unknown",
      brand: null,
      model: null,
      specifications: [],
      confidence: "insufficient",
      specificity: "generic",
    };
  }
  for (const rule of RULES) {
    if (rule.re.test(raw)) {
      const specs = [];
      const cfi = raw.match(/\b(CFI-\d+[A-Z]?)/i);
      if (cfi) specs.push({ key: "model_code", value: cfi[1].toUpperCase(), claimType: "verified_fact" });
      const ref = raw.match(/\b126610LN\b/i);
      if (ref) specs.push({ key: "reference", value: "126610LN", claimType: "verified_fact" });
      return {
        matchQuality: "high",
        brand: rule.brand,
        model: rule.model,
        category: rule.category,
        specifications: specs,
        confidence: "high",
        specificity: "exact",
        raw,
      };
    }
  }
  const generic = raw.length > 12 && !/\b(lot|mystery|wholesale|mixed)\b/i.test(raw);
  return {
    matchQuality: generic ? "medium" : "low",
    brand: null,
    model: null,
    specifications: [],
    confidence: generic ? "medium" : "insufficient",
    specificity: generic ? "partial" : "generic",
    raw,
  };
}