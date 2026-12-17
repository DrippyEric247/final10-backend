import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import ScoutDealCard from "../ScoutDealCard";
import { listingToDealIntelligence } from "../../../lib/listingToDealIntelligence";
import { EBAY_MONEY_BACK_GUARANTEE_POLICY_URL } from "../../../lib/ebayMoneyBackGuarantee";

const URL = "https://www.ebay.com/itm/777";

function intel(overrides = {}) {
  return listingToDealIntelligence({
    itemId: "777",
    title: "Seiko 5 Sports",
    price: 120,
    itemWebUrl: URL,
    trustScore: 70,
    primaryCategoryName: "Wristwatches",
    ...overrides,
  });
}

function flip() {
  fireEvent.click(screen.getByRole("button", { name: /Tap to reveal stats/i }));
}

describe("ScoutDealCard Money Back Guarantee", () => {
  test("front chip and back section on genuine eBay listing", () => {
    const { container } = render(<ScoutDealCard intelligence={intel()} liveListing />);
    expect(container.querySelector(".ebay-mbg-chip")).toBeTruthy();
    flip();
    const section = screen.getByRole("region", { name: "eBay Money Back Guarantee" });
    expect(within(section).getByRole("heading").textContent).toBe("eBay Money Back Guarantee");
    expect(section.textContent).toMatch(/doesn't arrive or doesn't match its description/i);
    expect(section.textContent).toMatch(/Eligibility, exclusions and deadlines apply/);
    expect(within(section).getByRole("link", { name: /Money Back Guarantee policy/i }).href).toBe(
      EBAY_MONEY_BACK_GUARANTEE_POLICY_URL
    );
    expect(section.textContent).toMatch(/not the Authenticity Guarantee program/i);
    expect(screen.getByRole("link", { name: "View Deal" }).href).toBe(URL);
  });

  test("MBG and Authenticity sections are separate", () => {
    const data = intel({ authenticityGuaranteeStatus: "unknown" });
    render(<ScoutDealCard intelligence={data} liveListing />);
    flip();
    expect(screen.getByRole("region", { name: "eBay Money Back Guarantee" })).toBeTruthy();
    expect(screen.getByRole("region", { name: "eBay Authenticity Guarantee" })).toBeTruthy();
  });

  test("compact mobile layout keeps chip readable", () => {
    const { container } = render(<ScoutDealCard intelligence={intel()} liveListing compact />);
    const chip = container.querySelector(".scout-card-scene--compact .ebay-mbg-chip--compact");
    expect(chip).toBeTruthy();
    expect(chip.textContent).toMatch(/MBG/);
    flip();
    expect(container.querySelector(".scout-card.is-flipped")).toBeTruthy();
  });

  test("synthetic fixture card has no MBG chip", () => {
    const data = intel({ itemId: "f10-mock-1", isSynthetic: true });
    const { container } = render(<ScoutDealCard intelligence={data} />);
    expect(container.querySelector(".ebay-mbg-chip")).toBeNull();
    flip();
    expect(screen.queryByRole("region", { name: "eBay Money Back Guarantee" })).toBeNull();
  });
});