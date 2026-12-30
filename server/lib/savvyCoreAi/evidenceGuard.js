function collectAllowedNumbers(evidence) {
  const allowed = new Set();
  const visit = (value) => {
    if (value == null) return;
    if (typeof value === "number" && Number.isFinite(value)) {
      allowed.add(Number(value.toFixed(2)));
      allowed.add(Math.round(value));
      return;
    }
    if (typeof value === "string") {
      const matches = value.match(/\d+(?:\.\d+)?/g) || [];
      for (const match of matches) allowed.add(Number(match));
      return;
    }
    if (Array.isArray(value)) value.forEach(visit);
    else if (typeof value === "object") Object.values(value).forEach(visit);
  };
  visit(evidence);
  return allowed;
}

export function extractMoneyMentions(text) {
  const matches = String(text || "").match(/\$\s*\d+(?:\.\d{1,2})?/g) || [];
  return matches.map((raw) => Number(raw.replace(/[^0-9.]/g, ""))).filter((n) => Number.isFinite(n));
}

export function guardBestMoveExplanation(explanation, evidence = {}) {
  const text = String(explanation || "").trim();
  if (!text) return { ok: false, reason: "empty_explanation" };
  const allowed = collectAllowedNumbers(evidence);
  const moneyValues = [];
  const visitMoney = (value, key = "") => {
    if (value == null) return;
    if (typeof value === "number" && Number.isFinite(value) && /price|value|amount|market|cost|fee/i.test(key)) {
      moneyValues.push(Number(value.toFixed(2)));
      return;
    }
    if (Array.isArray(value)) value.forEach((item) => visitMoney(item, key));
    else if (typeof value === "object") {
      Object.entries(value).forEach(([childKey, childValue]) => visitMoney(childValue, childKey));
    }
  };
  visitMoney(evidence);
  for (let i = 0; i < moneyValues.length; i += 1) {
    for (let j = i + 1; j < moneyValues.length; j += 1) {
      allowed.add(Number(Math.abs(moneyValues[i] - moneyValues[j]).toFixed(2)));
    }
  }
  const invented = extractMoneyMentions(text).filter((amount) => {
    return ![...allowed].some((allowedAmount) => Math.abs(allowedAmount - amount) < 0.021);
  });
  if (invented.length) {
    return { ok: false, reason: "fabricated_market_evidence", invented };
  }
  return { ok: true, reason: null, invented: [] };
}

export function parseJsonObject(text) {
  const raw = String(text || "").trim();
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    for (let start = raw.lastIndexOf("{"); start >= 0; start = raw.lastIndexOf("{", start - 1)) {
      for (let end = raw.lastIndexOf("}"); end > start; end = raw.lastIndexOf("}", end - 1)) {
        try {
          const parsed = JSON.parse(raw.slice(start, end + 1));
          if (parsed && typeof parsed === "object") return parsed;
        } catch {
          // Keep scanning for a valid JSON object inside reasoning text.
        }
      }
    }
    return null;
  }
}
