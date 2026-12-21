import {
  beginNewSavvyHuntSession,
  clearSavvyHuntSession,
  ensureSavvyHuntSessionId,
  HUNT_SESSION_FRESH_MS,
  isSavvyHuntSessionFresh,
  listingsQueryDataFromSession,
  readSavvyHuntSession,
  writeSavvyHuntSession,
} from "../savvyHuntSession";

const listing = (id) => ({ itemId: id, title: `Listing ${id}`, price: 20, imageUrl: `https://i.ebayimg.com/images/g/${id}/s-l1600.jpg` });

describe("savvy hunt session", () => {
  beforeEach(() => {
    window.sessionStorage.clear();
    window.localStorage.clear();
  });

  test("restores search, listings, and scroll after a reload", () => {
    writeSavvyHuntSession({
      huntStage: "results",
      query: "nintendo switch",
      searchInput: "nintendo switch",
      huntIntent: "browsing",
      items: [listing("a"), listing("b")],
      extraItems: [listing("c")],
      scrollY: 840,
      showAllSnipes: true,
    });
    const restored = readSavvyHuntSession();
    expect(restored.query).toBe("nintendo switch");
    expect(restored.listingIds).toEqual(["a", "b", "c"]);
    expect(restored.extraItems[0].itemId).toBe("c");
    expect(restored.scrollY).toBe(840);
    expect(restored.showAllSnipes).toBe(true);
    expect(restored.fresh).toBe(true);
  });

  test("does not restore a hunt that never reached results", () => {
    writeSavvyHuntSession({ huntStage: "search", query: "ps5", items: [listing("a")] });
    expect(readSavvyHuntSession()).toBeNull();
  });

  test("marks a snapshot stale after the freshness window so listings can refresh", () => {
    const saved = writeSavvyHuntSession({
      huntStage: "results",
      query: "camera",
      items: [listing("cam")],
    });
    expect(isSavvyHuntSessionFresh(saved, saved.savedAt + HUNT_SESSION_FRESH_MS - 10)).toBe(true);
    const later = readSavvyHuntSession(saved.savedAt + HUNT_SESSION_FRESH_MS + 5);
    expect(later.fresh).toBe(false);
    expect(listingsQueryDataFromSession(later).stale).toBe(true);
  });

  test("clearing the hunt drops both session and backup copies", () => {
    writeSavvyHuntSession({ huntStage: "results", query: "watch", items: [listing("w")] });
    clearSavvyHuntSession();
    expect(readSavvyHuntSession()).toBeNull();
  });

  test("a new hunt session id is unique and blocks the previous snapshot", () => {
    const firstId = ensureSavvyHuntSessionId();
    writeSavvyHuntSession({
      sessionId: firstId,
      huntStage: "results",
      query: "watch",
      items: [listing("w")],
    });
    const next = beginNewSavvyHuntSession();
    expect(next.sessionId).not.toBe(firstId);
    expect(readSavvyHuntSession()).toBeNull();
    expect(writeSavvyHuntSession({
      sessionId: firstId,
      huntStage: "results",
      query: "watch",
      items: [listing("w")],
    })).toBeNull();
  });
});
