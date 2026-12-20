import React from "react";
import { RARITY_COLORS } from "@savvy/core/intelligence";
import { act, render, screen, fireEvent, waitFor } from "@testing-library/react";
import ScoutDealCard from "../ScoutDealCard";
import SavvyPackOpening, { highestTier, packCountLabel } from "../SavvyPackOpening";
import ScoutDealDiscoveryResults, { chunkIntoPacks } from "../ScoutDealDiscoveryResults";
import {
  PS5_CARD_INTELLIGENCE,
  WATCH_CARD_INTELLIGENCE,
} from "../../../fixtures/scoutCardIntelligenceFixtures";
import { listingToDealIntelligence } from "../../../lib/listingToDealIntelligence";

jest.mock("../../../hooks/useDealCardFlipTutorialClaim", () => () => null);

function liveIntel(overrides = {}) {
  return listingToDealIntelligence({
    itemId: "123",
    title: "Nike Dunk Low",
    price: 120,
    itemWebUrl: "https://www.ebay.com/itm/123",
    trustScore: 65,
    ...overrides,
  });
}

describe("Scout Cards fixtures", () => {
  test("PS5 fixture is synthetic and has rarity styling", () => {
    expect(PS5_CARD_INTELLIGENCE.dataOrigin).toBe("synthetic_fixture");
    expect(RARITY_COLORS[PS5_CARD_INTELLIGENCE.rarity.tier]).toBeDefined();
  });

  test("watch-style incomplete cost flagged in fixture", () => {
    expect(WATCH_CARD_INTELLIGENCE.totalCost.complete).toBe(false);
    expect(WATCH_CARD_INTELLIGENCE.risks?.length).toBeGreaterThan(0);
  });
});

describe("ScoutDealCard", () => {
  test("live listing card shows eBay mark and live disclosure", () => {
    render(<ScoutDealCard intelligence={liveIntel()} liveListing />);
    expect(screen.getByLabelText(/eBay marketplace/i)).toBeTruthy();
    expect(screen.getByText(/Live eBay listing/i)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: "Nike Dunk Low" })).toBeTruthy();
  });

  test("live card without sold evidence says Not verified / Insufficient evidence", () => {
    render(<ScoutDealCard intelligence={liveIntel()} liveListing />);
    expect(screen.getByText("Not verified")).toBeTruthy();
    expect(screen.getByText("Insufficient evidence")).toBeTruthy();
    expect(screen.queryByText("Verified")).toBeNull();
  });

  test("synthetic sold comps are labeled demo data, never verified", () => {
    render(<ScoutDealCard intelligence={PS5_CARD_INTELLIGENCE} />);
    expect(screen.getByText(/Synthetic fixture/i)).toBeTruthy();
    expect(screen.getAllByText("Demo data").length).toBeGreaterThan(0);
    expect(screen.queryByText("Verified")).toBeNull();
  });

  test("rarity treatment class comes from intelligence tier", () => {
    const { container } = render(<ScoutDealCard intelligence={WATCH_CARD_INTELLIGENCE} />);
    const tier = WATCH_CARD_INTELLIGENCE.rarity.tier;
    expect(container.querySelector(`.scout-card-scene--${tier}`)).toBeTruthy();
  });

  test("flip transfers focus and exposes only the active face controls", () => {
    render(<ScoutDealCard intelligence={liveIntel()} liveListing />);
    const card = screen.getByRole("button", { name: /Tap to reveal stats/i });
    expect(screen.queryByRole("link", { name: "View Deal" })).toBeNull();
    card.focus();
    fireEvent.click(card);
    expect(screen.getByRole("heading", { name: "Pricing" })).toBeTruthy();
    const back = screen.getByRole("button", { name: /Show card front/i });
    expect(document.activeElement).toBe(back);
    expect(screen.getByRole("link", { name: "View Deal" }).href).toBe("https://www.ebay.com/itm/123");
    fireEvent.click(back);
    expect(document.activeElement).toBe(card);
  });

  test("Save calls handler and is hidden when no save action exists", () => {
    const onSave = jest.fn();
    const { rerender } = render(<ScoutDealCard intelligence={liveIntel()} liveListing onSave={onSave} />);
    fireEvent.click(screen.getByRole("button", { name: /Tap to reveal stats/i }));
    fireEvent.click(screen.getByRole("button", { name: "Add to Watchlist" }));
    expect(onSave).toHaveBeenCalledTimes(1);
    rerender(<ScoutDealCard intelligence={liveIntel()} liveListing />);
    expect(screen.queryByRole("button", { name: "Add to Watchlist" })).toBeNull();
  });

  test("auction without timing data does not claim it ended", () => {
    const intel = liveIntel({ isAuction: true, secondsRemaining: null });
    render(<ScoutDealCard intelligence={intel} liveListing />);
    expect(screen.queryByText(/Auction ended/i)).toBeNull();
  });

  test("scrolling the front details does not flip the card", () => {
    render(<ScoutDealCard intelligence={liveIntel({
      title: "Vintage collectible display frame",
      category: "Collectibles",
      brand: "Example Brand",
      model: "Collector Edition",
      size: "Large",
      condition: "Pre-owned",
      shortDescription: "A long listing note that belongs in the scroll area.",
      shippingSummary: "Tracked shipping in 3–5 days",
    })} liveListing />);
    const details = screen.getByRole("region", { name: "Listing details" });
    expect(details.tabIndex).toBe(0);
    expect(details.querySelector("h2").textContent).toBe("Vintage collectible display frame");
    ["Example Brand", "Collector Edition", "Large", "Pre-owned",
      "A long listing note", "Tracked shipping in 3–5 days"].forEach((text) => {
      expect(details.textContent).toContain(text);
    });
    fireEvent.wheel(details);
    fireEvent.touchMove(details);
    fireEvent.click(details);
    expect(screen.queryByRole("link", { name: "View Deal" })).toBeNull();
    expect(screen.getByRole("button", { name: /Tap to reveal stats/i })).toBeTruthy();
  });

  test("auction countdown uses live seconds", () => {
    const intel = liveIntel({ isAuction: true, secondsRemaining: 600 });
    render(<ScoutDealCard intelligence={intel} liveListing liveSeconds={125} />);
    expect(screen.getByText(/Ends 2m 05s/)).toBeTruthy();
  });
});

describe("SavvyPackOpening", () => {
  const cards = [
    { key: "a", intelligence: liveIntel({ itemId: "a", title: "Card A" }) },
    { key: "b", intelligence: { ...liveIntel({ itemId: "b", title: "Card B" }), rarity: { tier: "epic" } } },
  ];
  const renderCard = (card) => <div data-testid={`card-${card.key}`}>{card.intelligence.listing.title}</div>;

  test("highest tier reflects card intelligence", () => {
    expect(highestTier(cards)).toBe("epic");
  });

  test("pack count never calls synthetic fixtures live listings", () => {
    expect(packCountLabel([{ intelligence: PS5_CARD_INTELLIGENCE }])).toBe("1 demo card");
    expect(packCountLabel(cards)).toBe("2 live eBay listings");
  });

  test("sealed pack hides cards until torn; skip animation reveals immediately", () => {
    const onOpen = jest.fn();
    render(<SavvyPackOpening cards={cards} skipAnimation onOpen={onOpen} renderCard={renderCard} />);
    expect(screen.queryByTestId("card-a")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Tear open/i }));
    expect(onOpen).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("card-a")).toBeTruthy();
    expect(screen.getByTestId("card-b")).toBeTruthy();
  });

  test("previously opened pack renders cards without replay", () => {
    render(<SavvyPackOpening cards={cards} opened renderCard={renderCard} />);
    expect(screen.queryByRole("button", { name: /Tear open/i })).toBeNull();
    expect(screen.getByTestId("card-a")).toBeTruthy();
  });
});

describe("Wrapped Deal Cards", () => {
  const cards = [
    { key: "a", intelligence: liveIntel({ itemId: "a", title: "Card A" }) },
    { key: "b", intelligence: { ...liveIntel({ itemId: "b", title: "Card B" }), rarity: { tier: "epic" } } },
  ];
  const renderCard = (card, delay) => (
    <button type="button" data-delay={delay}>{`Real ${card.key}`}</button>
  );
  afterEach(() => jest.useRealTimers());

  test("opened cards stay hidden behind a wrapper until unwrapped", () => {
    const onUnwrap = jest.fn();
    render(
      <SavvyPackOpening cards={cards} opened unwrappedCards={new Set()} onUnwrap={onUnwrap} renderCard={renderCard} />
    );
    expect(screen.getAllByRole("button", { name: /Unwrap Deal Card/ })).toHaveLength(2);
    expect(screen.getAllByText("Tap to Unwrap").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Real a" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Unwrap Deal Card 1 of 2" }));
    expect(onUnwrap).toHaveBeenCalledWith(["a"]);
    expect(screen.getByRole("button", { name: "Real a" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Real b" })).toBeNull();
  });

  test("tear burst uses the card's own assessed rarity, never a random tier", () => {
    jest.useFakeTimers();
    const { container } = render(
      <SavvyPackOpening cards={cards} opened unwrappedCards={new Set()} renderCard={renderCard} />
    );
    const sleeve = () => container.querySelector('[data-card-key="b"] .sdw');
    expect(sleeve().style.getPropertyValue("--sdw-glow")).toBe("");
    fireEvent.click(screen.getByRole("button", { name: "Unwrap Deal Card 2 of 2" }));
    expect(sleeve().classList.contains("is-tearing")).toBe(true);
    expect(sleeve().style.getPropertyValue("--sdw-glow")).toBe(RARITY_COLORS.epic.glow);
    expect(screen.getByRole("button", { name: "Real b" }).dataset.delay).not.toBe("0");
    act(() => { jest.advanceTimersByTime(1000); });
    expect(sleeve()).toBeNull();
  });

  test("Unwrap all reveals every card once and reports each key once", () => {
    jest.useFakeTimers();
    const onUnwrap = jest.fn();
    render(
      <SavvyPackOpening cards={cards} opened unwrappedCards={new Set()} onUnwrap={onUnwrap} renderCard={renderCard} />
    );
    fireEvent.click(screen.getByRole("button", { name: "Unwrap all 2" }));
    act(() => { jest.advanceTimersByTime(2000); });
    expect(screen.getByRole("button", { name: "Real a" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Real b" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Unwrap/ })).toBeNull();
    expect(onUnwrap).toHaveBeenCalledTimes(1);
    expect(onUnwrap).toHaveBeenCalledWith(["a", "b"]);
  });

  test("already unwrapped cards render without a wrapper", () => {
    render(<SavvyPackOpening cards={cards} opened unwrappedCards={new Set(["a", "b"])} renderCard={renderCard} />);
    expect(screen.queryByRole("button", { name: /Unwrap/ })).toBeNull();
    expect(screen.getByRole("button", { name: "Real b" })).toBeTruthy();
  });

  test("wrapped cards keep a placeholder instead of mounting the live card", () => {
    const { container } = render(
      <SavvyPackOpening cards={cards} opened unwrappedCards={new Set()} renderCard={renderCard} />
    );
    expect(container.querySelectorAll(".sdp-unwrap__placeholder")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: "Real a" })).toBeNull();
  });
});

describe("chunkIntoPacks", () => {
  test("keeps every listing exactly once in packs of six", () => {
    const rows = Array.from({ length: 13 }, (_, i) => ({ key: `k${i}` }));
    const packs = chunkIntoPacks(rows);
    expect(packs.map((p) => p.cards.length)).toEqual([6, 6, 1]);
    expect(packs.flatMap((p) => p.cards.map((c) => c.key))).toEqual(rows.map((r) => r.key));
    expect(chunkIntoPacks(rows, 0).map((p) => p.cards.length)).toEqual([6, 6, 1]);
  });
});

describe("Scout discovery regression checks", () => {
  const entry = {
    key: "123",
    item: { itemId: "123", title: "Test PS5", price: 409.95 },
  };
  beforeEach(() => localStorage.clear());

  test("Open All is immediate and does not remount an opened, flipped card", () => {
    render(<ScoutDealDiscoveryResults entries={[entry, entry]} />);
    fireEvent.click(screen.getByRole("button", { name: "Reveal All" }));
    fireEvent.click(screen.getByRole("button", { name: /Tap to reveal stats/i }));
    const link = screen.getByRole("link", { name: "View Deal" });
    fireEvent.click(screen.getByRole("button", { name: "Reveal All" }));
    expect(screen.getByRole("link", { name: "View Deal" })).toBe(link);
  });

  test("unwrapped state survives remounting within the hunt without re-firing pack rewards", async () => {
    const onPackOpened = jest.fn();
    const { unmount } = render(<ScoutDealDiscoveryResults entries={[entry]} onPackOpened={onPackOpened} />);
    fireEvent.click(screen.getByRole("button", { name: /Tear open/i }), { detail: 1 });
    const sleeve = await screen.findByRole("button", { name: /Unwrap Deal Card/ }, { timeout: 3000 });
    expect(screen.queryByRole("button", { name: /Tap to reveal stats/i })).toBeNull();
    fireEvent.click(sleeve);
    expect(screen.getByRole("button", { name: /Tap to reveal stats/i })).toBeTruthy();
    unmount();
    render(<ScoutDealDiscoveryResults entries={[entry]} onPackOpened={onPackOpened} />);
    expect(screen.queryByRole("button", { name: /Tear open/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Unwrap Deal Card/ })).toBeNull();
    expect(screen.getByRole("button", { name: /Tap to reveal stats/i })).toBeTruthy();
    expect(onPackOpened).toHaveBeenCalledTimes(1);
  });

  test("a failed Save stays retryable and only success marks it saved", async () => {
    const save = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
    render(<ScoutDealDiscoveryResults entries={[entry]} onSave={save} skipAnimation />);
    fireEvent.click(screen.getByRole("button", { name: /Tear open/i }));
    fireEvent.click(screen.getByRole("button", { name: /Tap to reveal stats/i }));
    fireEvent.click(screen.getByRole("button", { name: "Add to Watchlist" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "Add to Watchlist" })).toBeTruthy());
    fireEvent.click(screen.getByRole("button", { name: "Add to Watchlist" }));
    await waitFor(() => expect(screen.getByRole("button", { name: "On Watchlist" })).toBeTruthy());
    expect(save).toHaveBeenCalledTimes(2);
  });

  test("refresh replaces seller evidence and source URLs on a listing with the same ID", () => {
    const { rerender } = render(<ScoutDealDiscoveryResults entries={[entry]} skipAnimation />);
    fireEvent.click(screen.getByRole("button", { name: /Tear open/i }));
    fireEvent.click(screen.getByRole("button", { name: /Tap to reveal stats/i }));
    const update = {
      ...entry, item: { ...entry.item, itemWebUrl: "https://www.ebay.ca/itm/123",
        sellerUsername: "test-seller", sellerFeedbackPercent: 80, sellerFeedbackCount: 20 },
    };
    rerender(<ScoutDealDiscoveryResults entries={[update]} skipAnimation />);
    expect(screen.getByRole("link", { name: "View Deal" }).href).toBe("https://www.ebay.ca/itm/123");
    expect(screen.getByText(/Lower positive-feedback percentage/i)).toBeTruthy();
  });
});