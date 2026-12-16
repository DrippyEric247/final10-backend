import { act, renderHook, waitFor } from "@testing-library/react";
import { useAuth } from "../context/AuthContext";
import { estimateDealRewards } from "../lib/api";
import { useDealRewardEstimate } from "./useDealRewardEstimate";

jest.mock("../context/AuthContext", () => ({ useAuth: jest.fn() }));
jest.mock("../lib/api", () => ({ estimateDealRewards: jest.fn() }));

const listing = { listingId: "123", price: 250 };
beforeEach(() => jest.clearAllMocks());

test("a guest never requests an authenticated estimate", async () => {
  useAuth.mockReturnValue({ user: null });
  const { result } = renderHook(() => useDealRewardEstimate(listing));
  await act(async () => { await result.current.refresh(); });
  expect(result.current).toMatchObject({ estimate: null, loading: false });
  expect(estimateDealRewards).not.toHaveBeenCalled();
});

test("signed-in accounts do not share estimates and a rejected request leaves no estimate", async () => {
  const estimate = { totalPoints: 12 };
  useAuth.mockReturnValue({ user: { id: "beta-one" } });
  estimateDealRewards.mockResolvedValueOnce({ estimates: { "123": estimate } });
  const { result, rerender } = renderHook(() => useDealRewardEstimate(listing));
  await waitFor(() => expect(result.current.estimate).toEqual(estimate));

  useAuth.mockReturnValue({ user: { id: "beta-two" } });
  estimateDealRewards.mockRejectedValue(new Error("401"));
  rerender();
  await waitFor(() => expect(result.current).toMatchObject({ estimate: null, loading: false }));
  expect(estimateDealRewards).toHaveBeenCalledTimes(2);
  await act(async () => { expect(await result.current.refresh()).toBeNull(); });
});
