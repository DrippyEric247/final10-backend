import { dealCardFrontFacts } from "../dealCardFrontFacts";
import { libraryEntryToIntelligence, watchPayloadFromItem } from "../dealCardLibraryClient";

jest.mock("../../services/authService", () => ({}));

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

  test("prioritizes shoe size for sneakers and uses unambiguous title model evidence", () => {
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
    expect(facts.specs).toEqual([{ label: "Shoe size", value: "10" }]);
    expect(facts.model).toBe("Dunk Low");
    expect(facts.brand).toBe("Nike");
    expect(facts.description).toBe("Worn twice.");
    expect(facts.shipping).toBe("Free shipping");
  });

  test("fills Jordan brand, model, and title size without guessing a missing size", () => {
    const coolGrey = dealCardFrontFacts({
      listing: {
        title: "Air Jordan 4 Cool Grey 2019 308497-007 Men's US 10",
        price: 180,
        category: "Athletic Shoes",
        condition: "Pre-owned",
      },
      productIdentity: {},
    });
    expect(coolGrey.brand).toBe("Jordan");
    expect(coolGrey.model).toBe("Air Jordan 4");
    expect(coolGrey.specs).toEqual([{ label: "Shoe size", value: "10" }]);
    expect(coolGrey.description).toBe("Not specified");

    const london = dealCardFrontFacts({
      listing: {
        title: "Air Jordan 4 London IV6048-001 Men Size",
        price: 160,
        category: "Athletic Shoes",
      },
      productIdentity: {},
    });
    expect(london.brand).toBe("Jordan");
    expect(london.model).toBe("Air Jordan 4");
    expect(london.specs).toEqual([{ label: "Shoe size", value: "Not specified" }]);
  });

  test("shows a supplied size outside apparel and never treats missing shipping as zero", () => {
    const listing = { category: "Home & Garden", size: "Queen", shippingCost: null };
    const facts = dealCardFrontFacts({ listing });
    expect(facts.specs).toContainEqual({ label: "Size", value: "Queen" });
    expect(facts.shipping).toBe("Not specified");
    expect(dealCardFrontFacts({ listing: { ...listing, shippingCost: "5.99" } }).shipping).toBe("Shipping $5.99");
    expect(dealCardFrontFacts({ listing, totalCost: { shipping: 7 } }).shipping).toBe("Shipping $7.00");
  });

  test("restores information from watchlist snapshots and older saved shipping text", () => {
    const saved = watchPayloadFromItem({
      itemId: "123",
      title: "Vintage display frame",
      size: "Large",
      price: 35,
      shortDescription: "Includes a wall mount.",
      shippingSummary: "Tracked shipping",
    });
    const facts = dealCardFrontFacts(libraryEntryToIntelligence({ ...saved, listingId: "123" }));
    expect(facts.specs).toContainEqual({ label: "Size", value: "Large" });
    expect(facts.description).toBe("Includes a wall mount.");
    expect(facts.shipping).toBe("Tracked shipping");
    const older = libraryEntryToIntelligence({ listingId: "456", title: "Vintage frame", shipping: "Local pickup" });
    expect(dealCardFrontFacts(older).shipping).toBe("Local pickup");
  });
});
