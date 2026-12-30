const { pathToFileURL } = require('url');
const path = require('path');

function loadCore() {
  const modulePath = path.join(__dirname, '../../packages/savvy-core/src/ai/index.js');
  return import(pathToFileURL(modulePath).href);
}

describe('Savvy Core AI Gateway V1', () => {
  beforeEach(async () => {
    const core = await loadCore();
    core.resetModelRateLimits();
  });

  test('selects free structured models by task complexity', async () => {
    const core = await loadCore();
    expect(core.selectModel({ task: 'search_intent' }).id).toBe('reflection/beam-contributor');
    expect(core.selectModel({ task: 'best_move_explain' }).id).toBe('reflection/beam-contributor');
    expect(core.selectModel({ task: 'best_move_explain' }).tier).toBe('free');
    expect(core.selectModel({ task: 'search_intent', allowPaid: false }).tier).toBe('free');
  });

  test('redacts gateway secrets from logs and errors', async () => {
    const core = await loadCore();
    expect(core.redactSecrets('Bearer vck_abc123 and AI_GATEWAY_API_KEY=vck_abc123')).not.toMatch(/vck_/);
    expect(core.assertNoSecrets('configured=true')).toBe(true);
  });

  test('native fallback classifies accessories, replicas, and complete products', async () => {
    const core = await loadCore();
    expect(core.nativeClassifyListing({ title: 'Sony PS5 DualSense charging dock only' }).accessory).toBe(true);
    expect(core.nativeClassifyListing({ title: 'Air Jordan 1 replica unauthorized' }).replica).toBe(true);
    expect(core.nativeClassifyListing({ title: 'Sony PlayStation 5 Disc Console' }).completeProduct).toBe(true);
    expect(core.nativeIdentifyProduct({ title: 'Sony PlayStation 5 console' }).model).toBe('PlayStation 5');
    expect(core.nativeSearchIntent('jordan 1 size 10 under $180 authentic').size).toBe('10');
  });

  test('parses JSON objects embedded in model reasoning text', async () => {
    const core = await loadCore();
    expect(core.parseJsonObject('Need fields.\\n{"brand":"Sony","model":"PlayStation 5"}\\nDone.')).toEqual({
      brand: 'Sony',
      model: 'PlayStation 5',
    });
  });

  test('rejects Best Move explanations that invent prices', async () => {
    const core = await loadCore();
    const evidence = { itemId: 'v1|123|0', price: 199.99, marketValue: 249.99, bidCount: 2 };
    expect(core.guardBestMoveExplanation('Listed at $199.99 versus market $249.99.', evidence).ok).toBe(true);
    expect(core.guardBestMoveExplanation('This listing is $50.00 below the marketplace market value.', evidence).ok).toBe(true);
    expect(core.guardBestMoveExplanation('This will sell for $399 tomorrow.', evidence).ok).toBe(false);
  });

  test('tracks cost, caches duplicates, and falls back when budget is exhausted', async () => {
    const core = await loadCore();
    const budget = core.createMemoryBudgetStore();
    const cache = core.createMemoryCache();
    let calls = 0;
    const createChatCompletion = async () => {
      calls += 1;
      return {
        id: 'gen_test',
        model: 'recursive/flint-v1.1',
        text: JSON.stringify({ brand: 'Sony', model: 'PlayStation 5', category: 'electronics', productType: 'console' }),
        usage: { promptTokens: 20, completionTokens: 12, totalTokens: 32, costUsd: 0 },
        latencyMs: 12,
      };
    };

    const first = await core.identifyProduct(
      { title: 'Sony PlayStation 5 console' },
      { budget, cache, createChatCompletion }
    );
    const second = await core.identifyProduct(
      { title: 'Sony PlayStation 5 console' },
      { budget, cache, createChatCompletion }
    );
    expect(first.source).toBe('ai_gateway');
    expect(first.result.model).toBe('PlayStation 5');
    expect(second.cacheHit).toBe(true);
    expect(calls).toBe(1);

    const exhausted = core.createMemoryBudgetStore({ spentUsd: 4.5 });
    await expect(exhausted.reserve({ estimatedUsd: 0.01, purpose: 'operating' })).rejects.toMatchObject({
      code: 'AI_BUDGET_EXCEEDED',
    });
    await expect(exhausted.reserve({ estimatedUsd: 0.01, purpose: 'testing' })).resolves.toMatchObject({
      reservedUsd: 0.01,
    });
  });

  test('prevents concurrent duplicate requests from double-spending', async () => {
    const core = await loadCore();
    const budget = core.createMemoryBudgetStore();
    const cache = core.createMemoryCache();
    let calls = 0;
    const createChatCompletion = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 40));
      return {
        id: 'gen_dup',
        model: 'recursive/flint-v1.1',
        text: JSON.stringify({ query: 'ps5', brand: 'Sony', model: 'PlayStation 5' }),
        usage: { promptTokens: 10, completionTokens: 8, totalTokens: 18, costUsd: 0 },
        latencyMs: 40,
      };
    };
    const [a, b] = await Promise.all([
      core.understandSearchIntent({ query: 'ps5' }, { budget, cache, createChatCompletion }),
      core.understandSearchIntent({ query: 'ps5' }, { budget, cache, createChatCompletion }),
    ]);
    expect(calls).toBe(1);
    expect([a.duplicatePrevented, b.duplicatePrevented].filter(Boolean).length).toBe(1);
  });

  test('falls back to native intelligence on rate limits', async () => {
    const core = await loadCore();
    const result = await core.classifyListing(
      { title: 'Sony PlayStation 5 Disc Console' },
      {
        budget: core.createMemoryBudgetStore(),
        cache: core.createMemoryCache(),
        createChatCompletion: async () => {
          const err = new Error('rate limited');
          err.code = 'AI_GATEWAY_RATE_LIMITED';
          err.status = 429;
          throw err;
        },
      }
    );
    expect(result.source).toBe('savvy_native');
    expect(result.result.completeProduct).toBe(true);
  });
});
