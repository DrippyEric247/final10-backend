/**
 * Documents Browse API authentication-related fields we read from live responses.
 * See packages/savvy-core buyerProtectionIntelligence.extractEbayBrowseAuthenticationEvidence.
 */

function copyPrograms(raw) {
  if (!Array.isArray(raw)) return null;
  const programs = [];
  for (const entry of raw) {
    if (entry == null) continue;
    const token = String(entry).trim();
    if (token) programs.push(token);
  }
  return programs.length ? programs : null;
}

function slimAddOnServices(raw) {
  if (!Array.isArray(raw)) return null;
  const out = [];
  for (const entry of raw.slice(0, 6)) {
    if (entry == null) continue;
    if (typeof entry === 'string') {
      out.push(entry.slice(0, 80));
      continue;
    }
    if (typeof entry === 'object') {
      const name = entry.name || entry.serviceName || entry.serviceType;
      if (name) out.push(String(name).slice(0, 80));
    }
  }
  return out.length ? out : null;
}

function captureBrowseAuthEvidence(item) {
  if (!item || typeof item !== 'object') return null;
  const seller = item.seller && typeof item.seller === 'object' ? item.seller : {};
  const programs = copyPrograms(item.qualifiedPrograms);
  const upper = programs ? programs.map((p) => p.toUpperCase()) : [];
  return {
    qualifiedPrograms: programs,
    authenticityGuaranteeObjectPresent:
      item.authenticityGuarantee != null &&
      typeof item.authenticityGuarantee === 'object' &&
      !Array.isArray(item.authenticityGuarantee),
    authenticityVerificationProgramListed: upper.includes('AUTHENTICITY_VERIFICATION'),
    ebayPlusProgramListed: upper.includes('EBAY_PLUS'),
    addOnServices: slimAddOnServices(item.addOnServices),
    condition: item.condition ? String(item.condition).slice(0, 60) : null,
    sellerFeedbackScore: Number.isFinite(Number(seller.feedbackScore))
      ? Number(seller.feedbackScore)
      : null,
  };
}

function publicBrowseAuthEvidence(item) {
  const snap = captureBrowseAuthEvidence(item);
  if (!snap) return { browseAuthEvidence: null };
  return { browseAuthEvidence: snap };
}

module.exports = {
  captureBrowseAuthEvidence,
  publicBrowseAuthEvidence,
};