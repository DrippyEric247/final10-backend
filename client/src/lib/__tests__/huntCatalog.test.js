import { buildHuntSearch, huntCategoryById, optionsForField } from '../huntCatalog';

describe('Customize Your Hunt catalog', () => {
  test('Jordan brand exposes Jordan models and BMW exposes chassis codes', () => {
    const sneakers = huntCategoryById('sneakers');
    const model = sneakers.fields.find((field) => field.id === 'model');
    expect(optionsForField(model, {})).toEqual([]);
    expect(optionsForField(model, { brand: 'Jordan' })).toContain('4');

    const auto = huntCategoryById('bmw-parts');
    const chassis = auto.fields.find((field) => field.id === 'chassis');
    expect(optionsForField(chassis, { make: 'BMW' })).toContain('E60');
    expect(optionsForField(chassis, {})).toEqual([]);
  });

  test('Browse All keeps the category keyword and drops optional filters', () => {
    const built = buildHuntSearch(
      huntCategoryById('sneakers'),
      { brand: 'Jordan', model: '4', minPrice: '50' },
      { browseAll: true }
    );
    expect(built.q).toBe('sneakers');
    expect(built.aspectFilter).toBe('');
    expect(built.minPrice).toBe('50');
  });

  test('aspect filters are attached only for values eBay taxonomy returned', () => {
    const built = buildHuntSearch(
      huntCategoryById('sneakers'),
      { brand: 'Jordan', model: '4' },
      { liveAspectValues: { brand: ['Jordan', 'Nike'] } }
    );
    expect(built.q).toContain('Jordan');
    expect(built.q).toContain('4');
    expect(built.aspectFilter).toBe('Brand:Jordan');
    expect(built.categoryId).toBe('15709');
  });

  test('blank budget and condition stay off the search', () => {
    const built = buildHuntSearch(huntCategoryById('gaming'), { platform: 'PlayStation' });
    expect(built.minPrice).toBe('');
    expect(built.maxPrice).toBe('');
    expect(built.conditionIds).toBe('');
  });
});