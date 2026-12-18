import { composeSavvyHunt, huntQuestionsFor, inferHuntCategory } from '../savvyHuntQuestions';

describe('Savvy Hunt questions', () => {
  test('infers a category and keeps the typed product as the query', () => {
    const category = inferHuntCategory('Jordan 4');
    expect(category.id).toBe('sneakers');
    const built = composeSavvyHunt('Jordan 4', category, { brand: 'Nike', size: '10' });
    expect(built.q).toContain('Jordan 4');
    expect(built.q).toContain('Nike');
    expect(built.q).toContain('10');
    expect(built.categoryId).toBe('');
  });

  test('uses the console category for a PS5 hunt and does not require a brand list', () => {
    const category = inferHuntCategory('PS5');
    expect(category.id).toBe('gaming');
    const questions = huntQuestionsFor(category);
    expect(questions.length).toBeGreaterThan(0);
    expect(questions.length).toBeLessThanOrEqual(3);
    const built = composeSavvyHunt('PS5', category, { brand: 'A brand eBay has never listed' });
    expect(built.q).toContain('PS5');
    expect(built.q).toContain('A brand eBay has never listed');
    expect(built.categoryId).toBe('139971');
  });

  test('a skipped custom product still searches the typed words', () => {
    expect(composeSavvyHunt('handmade ceramic lamp', null, {}).q).toBe('handmade ceramic lamp');
  });
});
