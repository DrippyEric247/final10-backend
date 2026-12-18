import { dealCardFrontFacts } from "../dealCardFrontFacts";

describe("deal card front facts", () => {
  test("shows clothing measurements that were supplied and leaves the rest unspecified", () => {
    const facts = dealCardFrontFacts({
      listing: {
        title: "Levi's 501 jeans",
        price: 40,
        category: "Clothing",
        condition: "Pre-owned",
        aspects: [
          { name: "Waist", value: "32" },
          { name: "Inseam", value: "30" },
        ],
      },
      productIdentity: {},
    });
    expect(facts.specs.map((row) => `${row.label}: ${row.value}`)).toEqual([
      "Size: Not specified",
      "Waist: 32",
      "Inseam: 30",
      "Fit: Not specified",
    ]);
    expect(facts.brand).toBe("Not specified");
    expect(facts.description).toBe("Not specified");
    expect(facts.shipping).toBe("Not specified");
  });

  test("falls back to listingTitle when title is absent", () => {
    const facts = dealCardFrontFacts({
      listing: { listingTitle: "Sony PS5 Digital", price: 399 },
      productIdentity: {},
    });
    expect(facts.title).toBe("Sony PS5 Digital");
  });

  test("prioritizes shoe size for sneakers and does not invent a model from the title", () => {
    const facts = dealCardFrontFacts({
      listing: {
        title: "Nike Dunk Low Panda size 10",
        price: 90,
        category: "Shoes",
        aspects: [{ name: "Shoe Size", value: "10" }],
        shortDescription: "Worn twice.",
        freeShipping: true,
      },
      productIdentity: { brand: "Nike" },
    });
    expect(facts.specs[0]).toEqual({ label: "Shoe size", value: "10" });
    expect(facts.model).toBe("Not specified");
    expect(facts.brand).toBe("Nike");
    expect(facts.description).toBe("Worn twice.");
    expect(facts.shipping).toBe("Free shipping");
  });
});
