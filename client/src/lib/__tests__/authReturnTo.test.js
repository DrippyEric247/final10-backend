import { safeReturnPath } from "../authReturnTo";

describe("auth return path", () => {
  test("keeps a Deal Card deep link and rejects open redirects", () => {
    expect(safeReturnPath("/deal-card/ebay/v1%7C397344467509%7C0")).toBe(
      "/deal-card/ebay/v1%7C397344467509%7C0"
    );
    expect(safeReturnPath("https://evil.example/deal-card")).toBeNull();
    expect(safeReturnPath("//evil.example")).toBeNull();
    expect(safeReturnPath("/login")).toBeNull();
  });
});
