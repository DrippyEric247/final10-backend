const { applySearchRelevance, preferredCategoryForQuery } = require('../lib/searchRelevance');

function item(title, category = '') {
  return { itemId: title, title, primaryCategoryName: category, price: 9999, marketValue: null };
}

describe('search relevance parity', () => {
  test('sneakers keep shoes and drop sneaker-themed shirts', () => {
    const result = applySearchRelevance([
      item('Air Jordan 1 Retro High', 'Athletic Shoes'),
      item('Jordan 4 Military Blue', 'Men\'s Athletic Shoes'),
      item('Sneakerhead graphic t-shirt', 'T-Shirts'),
      item('Vintage jacket sneaker print', 'Coats and Jackets'),
    ], 'sneakers');
    expect(result.items.map((row) => row.title)).toEqual([
      'Air Jordan 1 Retro High',
      'Jordan 4 Military Blue',
    ]);
    expect(result.removed).toHaveLength(2);
    expect(result.items.every((row) => row.price === 9999)).toBe(true);
  });

  test('Jordan 4, PS5, Rolex and RTX 4090 drop accessories but not the product', () => {
    expect(applySearchRelevance([
      item('Jordan 4 Bred Reimagined', 'Athletic Shoes'),
      item('Jordan 4 poster'),
    ], 'Jordan 4').items).toHaveLength(1);

    expect(applySearchRelevance([
      item('Sony PlayStation 5 Disc Console'),
      item('PS5 console skin sticker'),
      item('PS5 HDMI cable'),
    ], 'PS5').removed.map((row) => row.reason)).toEqual(['console_accessory', 'console_accessory']);

    expect(applySearchRelevance([
      item('Rolex Submariner 126610LN', 'Wristwatches'),
      item('Rolex box only'),
      item('Rolex replacement strap'),
    ], 'Rolex').items.map((row) => row.title)).toEqual(['Rolex Submariner 126610LN']);

    expect(applySearchRelevance([
      item('NVIDIA GeForce RTX 4090 Graphics Card', 'Graphics/Video Cards'),
      item('RTX 4090 GPU cooler'),
      item('Dell Alienware X16 i9 RTX 4090 laptop'),
    ], 'RTX 4090').items.map((row) => row.title)).toEqual([
      'NVIDIA GeForce RTX 4090 Graphics Card',
    ]);
    expect(applySearchRelevance([
      item('Sony PlayStation 5 Disc Console'),
      item('Grand Theft Auto 6 PS5'),
    ], 'PS5').items).toHaveLength(1);

    expect(applySearchRelevance([
      item('MSI GeForce RTX 4090 24GB Graphics Card', 'Graphics/Video Cards'),
      item('GIGABYTE GeForce RTX 4080 SUPER 16GB Graphics Card', 'Graphics/Video Cards'),
      item('PNY RTX 4090 No Core FOR PARTS', 'Graphics/Video Cards'),
    ], 'RTX 4090').items.map((row) => row.title)).toEqual([
      'MSI GeForce RTX 4090 24GB Graphics Card',
    ]);

    expect(applySearchRelevance([
      item('Rolex Submariner 14060 Black Dial', 'Wristwatches'),
      item('ROLEX CELLINI MOVEMENT, DIAL AND SIGNED GOLD CROWN'),
    ], 'Rolex').items.map((row) => row.title)).toEqual([
      'Rolex Submariner 14060 Black Dial',
    ]);
  });

  test('clothing and a brand-only Nike search are not forced into sneakers', () => {
    const shirts = [
      item('Nike graphic t-shirt', 'T-Shirts'),
      item('Carhartt jacket', 'Coats and Jackets'),
    ];
    expect(applySearchRelevance(shirts, 'clothing').items).toHaveLength(2);
    expect(applySearchRelevance([
      item('Hanes Men Crew neck T-Shirt'),
      item('Microfiber Cleaning Cloth'),
      item('18 inch Doll Clothes Dress', 'Doll Clothing'),
      item('Clothing Moth Traps 8 Pack'),
      item('Underwear Washing Machine Mini Socks'),
      item('Heated Vest Battery Power Bank'),
      item('Gucci Embroidered Patch Sew On Jacket'),
      item('Lalaloopsy Clothing Outfits Party Dress'),
      item('DIY Iron On Denim Fabric Patches Jeans Repair Kit'),
      item('JNCO Jeans Vintage Print Ad Poster'),
      item('Cashmere Comb Sweater Shaver Lint Remover'),
      item('Ariat Work Pants'),
    ], 'clothing').items.map((row) => row.title)).toEqual([
      'Hanes Men Crew neck T-Shirt',
      'Ariat Work Pants',
    ]);
    expect(applySearchRelevance(shirts, 'Nike').items).toHaveLength(2);
  });

  test('an accessory search keeps the accessory and an explicit category wins', () => {
    const cable = applySearchRelevance([
      item('PS5 HDMI cable'),
      item('PlayStation 5 console'),
    ], 'PS5 cable');
    expect(cable.items.map((row) => row.title)).toContain('PS5 HDMI cable');
    expect(preferredCategoryForQuery('RTX 4090', '')).toBe('27386');
    expect(preferredCategoryForQuery('RTX 4090', '175673')).toBe('175673');
    expect(preferredCategoryForQuery('PS5', '')).toBe('139971');
    expect(preferredCategoryForQuery('PS5 cable', '')).toBe('');
    expect(preferredCategoryForQuery('sneakers', '')).toBe('');
  });
});