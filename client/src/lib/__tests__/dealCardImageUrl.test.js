import { dealCardImageUrl } from "../dealCardImageUrl";

describe("dealCardImageUrl", () => {
  test("rewrites eBay originals to a card-sized bitmap", () => {
    expect(dealCardImageUrl("https://i.ebayimg.com/images/g/pc/s-l1600.jpg")).toBe(
      "https://i.ebayimg.com/images/g/pc/s-l800.jpg"
    );
    expect(dealCardImageUrl("https://i.ebayimg.com/thumbs/images/g/x/s-l140.webp")).toBe(
      "https://i.ebayimg.com/thumbs/images/g/x/s-l800.webp"
    );
  });

  test("leaves non-eBay URLs unchanged", () => {
    expect(dealCardImageUrl("https://cdn.example.com/photo.jpg")).toBe("https://cdn.example.com/photo.jpg");
    expect(dealCardImageUrl("")).toBe("");
  });
});
