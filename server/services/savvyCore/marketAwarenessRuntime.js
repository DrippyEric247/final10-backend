const path = require('path');
const { pathToFileURL } = require('url');
const fs = require('fs');
const { runTask } = require('./aiGatewayRuntime');

let corePromise = null;

function resolveCoreModulePath() {
  const candidates = [
    path.join(__dirname, '../../../packages/savvy-core/src/marketAwareness/index.js'),
    path.join(__dirname, '../../packages/savvy-core/src/marketAwareness/index.js'),
    path.join(__dirname, '../../lib/savvyCoreMarketAwareness/index.js'),
  ];
  const found = candidates.find((candidate) => fs.existsSync(candidate));
  if (!found) throw new Error('Savvy Core market awareness module is not available in this runtime');
  return found;
}

function loadCore() {
  if (!corePromise) corePromise = import(pathToFileURL(resolveCoreModulePath()).href);
  return corePromise;
}

async function buildMarketAwareness(input = {}, { allowAi = false } = {}) {
  const core = await loadCore();
  const query = String(input.query || '').trim();
  let intent = core.suggestAlternativeMarketplaces({
    query,
    category: input.category || '',
    condition: input.condition || null,
    budget: input.budget || null,
  }).intent;
  let ai = { used: false, source: 'savvy_native', cacheHit: false };

  const nativeHigh = intent?.brand && intent?.model;
  if (allowAi && query && !nativeHigh) {
    const aiIntent = await runTask('search_intent', { query });
    ai = {
      used: aiIntent.source === 'ai_gateway',
      source: aiIntent.source,
      cacheHit: Boolean(aiIntent.cacheHit),
      fallbackReason: aiIntent.fallbackReason || null,
      model: aiIntent.model || null,
    };
    if (aiIntent.result) {
      intent = { ...intent, ...aiIntent.result, source: aiIntent.source };
    }
  }

  const awareness = core.suggestAlternativeMarketplaces({
    query,
    category: input.category || intent.category || '',
    condition: input.condition || intent.condition || null,
    budget: input.budget || intent.maxPrice || null,
    intent,
  });

  return {
    ...awareness,
    intent,
    ai,
    verifiedListings: core.sanitizeVerifiedListings(input.verifiedListings || []),
    research: {
      webSearchEnabled: false,
      reason: 'Web search is not used for listing discovery. Alternative marketplaces are general guidance with outbound links only.',
    },
  };
}

async function compareOffer(input = {}) {
  const core = await loadCore();
  return core.compareCustomerOffer({
    offer: input.offer || {},
    verifiedListings: input.verifiedListings || [],
  });
}

async function explainBestMoveFromEvidence(evidence = {}, { allowAi = false } = {}) {
  if (!allowAi) {
    const coreAiPath = [
      path.join(__dirname, '../../../packages/savvy-core/src/ai/index.js'),
      path.join(__dirname, '../../lib/savvyCoreAi/index.js'),
    ].find((candidate) => fs.existsSync(candidate));
    const aiCore = await import(pathToFileURL(coreAiPath).href);
    return {
      source: 'savvy_native',
      coverageLabel: 'Best Move is the best verified option within Final10\'s current marketplace coverage.',
      result: aiCore.nativeBestMoveExplanation(evidence),
    };
  }
  const explained = await runTask('best_move_explain', { evidence });
  return {
    ...explained,
    coverageLabel: 'Best Move is the best verified option within Final10\'s current marketplace coverage.',
  };
}

module.exports = {
  loadCore,
  buildMarketAwareness,
  compareOffer,
  explainBestMoveFromEvidence,
};
