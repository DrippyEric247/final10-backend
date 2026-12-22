import React from "react";
import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";
import SavvyCashbackPreview from "../SavvyCashbackPreview";

let mockCfg = { savvyCashbackPreview: false };

jest.mock("../../../lib/useAppConfig", () => ({
  useAppConfig: () => ({ cfg: mockCfg }),
}));

describe("Savvy Cashback preview", () => {
  test("stays hidden when the feature flag is off", () => {
    mockCfg = { savvyCashbackPreview: false };
    const { container } = render(<SavvyCashbackPreview />);
    expect(container).toBeEmptyDOMElement();
  });

  test("shows the coming soon copy without offering redemption", () => {
    mockCfg = { savvyCashbackPreview: true };
    render(<SavvyCashbackPreview />);
    expect(screen.getByText("Savvy Cashback — Coming Soon")).toBeInTheDocument();
    expect(screen.getByText("Get to stackin'!"));
    expect(screen.getByText(/Monetary redemption is not available/)).toBeInTheDocument();
    expect(screen.getByText(/conversion rate is not finalized/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /redeem|cash out|withdraw/i })).toBeNull();
  });
});
