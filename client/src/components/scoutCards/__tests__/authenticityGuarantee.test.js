import React from "react";
import { render, screen, fireEvent, within } from "@testing-library/react";
import ScoutDealCard from "../ScoutDealCard";
import { PS5_CARD_INTELLIGENCE, WATCH_CARD_INTELLIGENCE } from "../../../fixtures/scoutCardIntelligenceFixtures";
import { listingToDealIntelligence, alertAuctionToListing } from "../../../lib/listingToDealIntelligence";
import {
  AUTHENTICITY_CHECK_EXPLANATION,
  isAuthenticityApplicableListing,
  resolveCardAuthenticity,
} from "../../../lib/authenticityGuaranteeCard";

const URL = "https://www.ebay.com/itm/555";

function intel(overrides = {}) {
  return listingToDealIntelligence({
    itemId: "555",
    title: "Omega Seamaster Diver 300M 42mm",
    price: 3200,
    itemWebUrl: URL,
    trustScore: 70,
    primaryCategoryName: "Wristwatches",
    ...overrides,
  });
}

function flip() {
  fireEvent.click(screen.getByRole("button", { name: /Tap to reveal stats/i }));
}

function authSection() {
  return screen.getByRole("region", { name: "eBay Authenticity Guarantee" });
}

describe("resolveCardAuthenticity", () => {
  test("only listing-level eligible status confirms the program", () => {
    expect(
      resolveCardAuthenticity({
        authenticityGuaranteeStatus: "eligible",
        title: "Air Jordan 1 Retro High OG",
        primaryCategoryName: "Athletic Shoes",
      }).state
    ).toBe("eligible");
  });

  test("brand, price and category never imply eligibility", () => {
    const luxury = {
      title: "Rolex Submariner Date 126610LN Louis Vuitton Hermes",
      price: 14500,
      primaryCategoryName: "Wristwatches",
      authenticityGuaranteeStatus: "unknown",
    };
    expect(resolveCardAuthenticity(luxury).state).toBe("check");
    expect(resolveCardAuthenticity({ ...luxury, authenticityGuaranteeStatus: undefined }).state).toBe("check");
  });

  test("ineligible in an applicable category is shown as check, never as not covered", () => {
    expect(
      resolveCardAuthenticity({
        title: "Air Jordan 1 Retro High OG",
        primaryCategoryName: "Athletic Shoes",
        authenticityGuaranteeStatus: "ineligible",
      }).state
    ).toBe("check");
  });

  test.each([
    ["Wristwatches", "Seiko 5 automatic"],
    ["Athletic Shoes", "Runner"],
    ["Women's Bags & Handbags", "Tote"],
    ["Fine Jewelry", "Pendant"],
    ["CCG Individual Cards", "Charizard"],
    ["Sports Trading Cards", "Rookie"],
    ["Coins: US", "Morgan dollar"],
  ])("%s is an applicable category for the check prompt", (primaryCategoryName, title) => {
    expect(isAuthenticityApplicableListing({ primaryCategoryName, title })).toBe(true);
  });

  test("electronics and household items are not applicable", () => {
    expect(isAuthenticityApplicableListing({ title: "PS5 Slim Console 1TB", primaryCategoryName: "Video Game Consoles" })).toBe(false);
    expect(isAuthenticityApplicableListing({ title: "KitchenAid Stand Mixer" })).toBe(false);
  });

  test("synthetic, alert snapshot and link-less listings never confirm eligibility", () => {
    const item = { title: "Rolex", authenticityGuaranteeStatus: "eligible" };
    expect(resolveCardAuthenticity(item, { isSynthetic: true }).state).toBe("not_applicable");
    expect(resolveCardAuthenticity(item, { isAlertSnapshot: true }).state).toBe("check");
    expect(resolveCardAuthenticity(item, { hasSourceListing: false }).state).toBe("not_applicable");
  });
});

describe("ScoutDealCard authenticity states", () => {
  test("confirmed: front chip + back section distinguish eligibility from completed authentication", () => {
    const data = intel({ authenticityGuaranteeStatus: "eligible", qualifiedPrograms: ["AUTHENTICITY_GUARANTEE"] });
    const { container } = render(<ScoutDealCard intelligence={data} liveListing />);
    const chip = container.querySelector(".scout-auth-chip--eligible");
    expect(chip.textContent).toMatch(/Protected|Authenticity Guarantee/);
    flip();
    const section = authSection();
    expect(within(section).getByRole("heading").textContent).toBe("eBay Authenticity Guarantee — Eligible");
    expect(section.textContent).toMatch(/has not been authenticated yet/);
    expect(section.textContent).toMatch(/Separate from seller trust, pricing confidence and card rarity/);
    expect(screen.getByRole("link", { name: "View Deal" }).href).toBe(URL);
  });

  test("unknown: check-on-eBay prompt with the exact verification sentence and View Deal", () => {
    const data = intel({ authenticityGuaranteeStatus: "unknown" });
    const { container } = render(<ScoutDealCard intelligence={data} liveListing />);
    expect(container.querySelector(".scout-auth-chip--check").textContent).toMatch(/Check on eBay|check eBay/i);
    flip();
    const section = authSection();
    expect(within(section).getByRole("heading").textContent).toBe("Authenticity Guarantee — Check on eBay");
    expect(within(section).getByText(AUTHENTICITY_CHECK_EXPLANATION)).toBeTruthy();
    expect(section.textContent).toMatch(/Open eBay listing to verify Authenticity Guarantee/);
    expect(section.textContent).not.toMatch(/— Eligible/);
    expect(screen.getByRole("link", { name: "View Deal" }).href).toBe(URL);
  });

  test("not applicable: no chip and no section for an electronics listing", () => {
    const data = intel({ title: "PS5 Slim Console 1TB", primaryCategoryName: "Video Game Consoles" });
    const { container } = render(<ScoutDealCard intelligence={data} liveListing />);
    expect(container.querySelector(".scout-auth-chip")).toBeNull();
    flip();
    expect(screen.queryByRole("region", { name: "eBay Authenticity Guarantee" })).toBeNull();
    expect(screen.getByRole("link", { name: "View Deal" }).href).toBe(URL);
  });

  test("saved alert snapshot with eligible status is downgraded to check", () => {
    const listing = alertAuctionToListing({
      itemId: "555",
      title: "Omega Seamaster Diver 300M",
      currentBid: 3000,
      itemWebUrl: URL,
      category: "Wristwatches",
      authenticityGuaranteeStatus: "eligible",
    });
    const data = listingToDealIntelligence({
      ...listing,
      authenticityGuaranteeStatus: "eligible",
      isAlertSnapshot: true,
    });
    render(<ScoutDealCard intelligence={data} liveListing />);
    flip();
    expect(within(authSection()).getByRole("heading").textContent).toBe("Authenticity Guarantee — Check on eBay");
    expect(authSection().textContent).toMatch(/Saved alert match/);
  });

  test("synthetic fixtures show no authenticity claim", () => {
    for (const fixture of [PS5_CARD_INTELLIGENCE, WATCH_CARD_INTELLIGENCE]) {
      const { container, unmount } = render(<ScoutDealCard intelligence={fixture} />);
      expect(container.querySelector(".scout-auth-chip")).toBeNull();
      expect(container.querySelector(".scout-auth-section")).toBeNull();
      unmount();
    }
    const synthetic = intel({ itemId: "f10-mock-1", authenticityGuaranteeStatus: "eligible" });
    expect(synthetic.authenticity.cardState || synthetic.authenticity.state).toBe("not_applicable");
  });

  test("authenticity stays out of seller trust, rarity and evidence confidence", () => {
    const eligible = intel({ authenticityGuaranteeStatus: "eligible" });
    const unknown = intel({ authenticityGuaranteeStatus: "unknown" });
    expect(eligible.sellerEvidence).toEqual(unknown.sellerEvidence);
    expect(eligible.rarity).toEqual(unknown.rarity);
    expect(eligible.evidenceConfidence).toBe(unknown.evidenceConfidence);
    expect(eligible.marketValues).toEqual(unknown.marketValues);
    expect(JSON.stringify(WATCH_CARD_INTELLIGENCE.sellerEvidence)).not.toMatch(/authentic/i);
  });

  test("compact (mobile) card keeps chip, flip, Save and View Deal working", () => {
    const onSave = jest.fn();
    const data = intel({ authenticityGuaranteeStatus: "unknown" });
    const { container } = render(<ScoutDealCard intelligence={data} liveListing compact onSave={onSave} />);
    expect(container.querySelector(".scout-card-scene--compact .scout-auth-chip--check")).toBeTruthy();
    flip();
    expect(container.querySelector(".scout-card.is-flipped")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Add to Watchlist" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "View Deal" }).href).toBe(URL);
    fireEvent.click(screen.getByRole("button", { name: /Show card front/i }));
    expect(container.querySelector(".scout-card.is-flipped")).toBeNull();
  });
});