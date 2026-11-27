import "@testing-library/jest-dom";
import { render, screen } from "@testing-library/react";

const useAdminPledgeMetrics = jest.fn();

jest.mock("@/legacy/to-port/components/admin/metrics/useMetrics", () => ({
  useAdminPledgeMetrics: () => useAdminPledgeMetrics(),
}));

import { PledgeCards } from "../PledgeCards";

describe("PledgeCards", () => {
  beforeEach(() => {
    useAdminPledgeMetrics.mockReturnValue({
      metrics: { totalAmountCents: 123450, totalPledges: 4 },
      error: undefined,
      isLoading: false,
    });
  });

  it("renders the all-time amount and pledge-row count", () => {
    render(<PledgeCards />);

    expect(screen.getByText("$1,234.50")).toBeInTheDocument();
    expect(screen.getByText("4")).toBeInTheDocument();
    expect(screen.getByText("Pledged total")).toBeInTheDocument();
    expect(screen.getByText("Pledges")).toBeInTheDocument();
    expect(screen.getByText("All time")).toBeInTheDocument();
  });

  it("keeps truthful zeroes visible on the admin surface", () => {
    useAdminPledgeMetrics.mockReturnValue({
      metrics: { totalAmountCents: 0, totalPledges: 0 },
      error: undefined,
      isLoading: false,
    });

    render(<PledgeCards />);

    expect(screen.getByText("$0")).toBeInTheDocument();
    expect(screen.getByText("0")).toBeInTheDocument();
  });

  it("renders an error instead of substituting zeroes", () => {
    useAdminPledgeMetrics.mockReturnValue({
      metrics: undefined,
      error: new Error("Pledge totals unavailable"),
      isLoading: false,
    });

    render(<PledgeCards />);

    expect(screen.getByRole("alert")).toHaveTextContent("Pledge totals unavailable");
    expect(screen.queryByText("$0")).not.toBeInTheDocument();
  });

  it("does not render figures while the aggregate read is loading", () => {
    useAdminPledgeMetrics.mockReturnValue({
      metrics: undefined,
      error: undefined,
      isLoading: true,
    });

    render(<PledgeCards />);

    expect(screen.queryByText("Pledged total")).not.toBeInTheDocument();
    expect(screen.queryByText("Pledges")).not.toBeInTheDocument();
  });
});
