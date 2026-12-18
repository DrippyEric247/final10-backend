import { buildHuntSearch, huntCategoryById, suggestionsForField } from '../huntCatalog';

const LIVE_BRANDS = { brand: ['Nike', 'Jordan', 'Rolex'], make: ['BMW', 'Toyota'] };

describe('Customize Your Hunt brand and model search', () => {
  test('model suggestions are available before a brand is chosen', () => {
    const model = huntCategoryById('sneakers').fields.find((field) => field.id === 'model');
    expect(model.type).toBe('suggest');
    expect(suggestionsForField(model, {})).toContain('4');
    expect(suggestionsForField(model, { brand: 'Jordan' })).toContain('11');
    expect(suggestionsForField(model, { brand: 'Jordan' })).not.toContain('Dunk');
  });

  test('Nike, Jordan, and Air Jordan stay distinct except for the Air Jordan alias', () => {
    const sneakers = huntCategoryById('sneakers');
    const nike = buildHuntSearch(sneakers, { brand: 'Nike', size: '10' }, { liveAspectValues: LIVE_BRANDS });
    expect(nike.aspectFilter).toBe('Brand:Nike');
    expect(nike.q).toContain('10');
    expect(nike.normalizedBrand).toBe('Nike');

    const jordan = buildHuntSearch(sneakers, { brand: 'Jordan', model: '4' }, { liveAspectValues: LIVE_BRANDS });
    expect(jordan.aspectFilter).toBe('Brand:Jordan');
    expect(jordan.aspectFilter).not.toContain('Nike');
    expect(jordan.normalizedModel).toBe('4');

    const alias = buildHuntSearch(sneakers, { brand: 'Air Jordan', model: '1' }, { liveAspectValues: LIVE_BRANDS });
    expect(alias.q).toContain('Air Jordan');
    expect(alias.aspectFilter).toBe('Brand:Jordan');
    expect(alias.normalizedBrand).toBe('Jordan');
  });

  test('Supreme, Rolex, BMW, and a custom brand', () => {
    const fashion = buildHuntSearch(
      huntCategoryById('fashion'),
      { brand: 'Supreme', model: 'Box Logo' },
      { liveAspectValues: { brand: ['Nike'] } }
    );
    expect(fashion.q).toContain('Supreme');
    expect(fashion.aspectFilter).toBe('');
    expect(fashion.normalizedBrand).toBe('Supreme');

    const rolex = buildHuntSearch(
      huntCategoryById('watches'),
      { brand: 'Rolex', model: 'Submariner' },
      { liveAspectValues: LIVE_BRANDS }
    );
    expect(rolex.aspectFilter).toBe('Brand:Rolex');
    expect(rolex.normalizedModel).toBe('Submariner');

    const bmw = buildHuntSearch(
      huntCategoryById('bmw-parts'),
      { make: 'BMW', model: 'M3', chassis: 'E60' },
      { liveAspectValues: LIVE_BRANDS }
    );
    expect(bmw.aspectFilter).toBe('Make:BMW');
    expect(bmw.q).toContain('E60');
    expect(bmw.normalizedBrand).toBe('BMW');

    const custom = buildHuntSearch(
      huntCategoryById('sneakers'),
      { brand: 'Final10 Atelier', model: 'Night Run', minPrice: '40', conditionIds: '3000' },
      { liveAspectValues: LIVE_BRANDS }
    );
    expect(custom.aspectFilter).toBe('');
    expect(custom.q).toContain('Final10 Atelier');
    expect(custom.q).toContain('Night Run');
    expect(custom.minPrice).toBe('40');
    expect(custom.conditionIds).toBe('3000');
    expect(custom.normalizedBrand).toBe('Final10 Atelier');
    expect(custom.normalizedModel).toBe('Night Run');
  });

  test('Browse All drops brand and model keywords', () => {
    const built = buildHuntSearch(
      huntCategoryById('sneakers'),
      { brand: 'Jordan', model: '4', minPrice: '50' },
      { browseAll: true, liveAspectValues: LIVE_BRANDS }
    );
    expect(built.q).toBe('sneakers');
    expect(built.aspectFilter).toBe('');
    expect(built.normalizedBrand).toBe('');
    expect(built.minPrice).toBe('50');
  });
});