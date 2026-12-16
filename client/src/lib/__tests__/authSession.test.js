/**
 * Email/password session contract — localStorage key used by AuthContext.
 */

const STORAGE_KEY = "f10_token";

function applyAuthToken(token) {
  if (token) localStorage.setItem(STORAGE_KEY, token);
  else localStorage.removeItem(STORAGE_KEY);
}

describe("email auth session storage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  test("stores JWT under f10_token", () => {
    applyAuthToken("sample.jwt.segment");
    expect(localStorage.getItem(STORAGE_KEY)).toBe("sample.jwt.segment");
  });

  test("clears f10_token on logout shape", () => {
    applyAuthToken("sample.jwt.segment");
    applyAuthToken(null);
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });
});