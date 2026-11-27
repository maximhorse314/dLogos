/**
 * ConversionFunnel — render test
 *
 * Mocks:
 *  - usePostHogMetrics → returns fixture funnel steps
 */

import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";

// ─── Mock Tooltip (requires TooltipProvider in jsdom) ─────────────────────────
jest.mock("@/components/ui/tooltip", () => ({
  Tooltip: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  TooltipTrigger: ({ children, asChild }: { children: React.ReactNode; asChild?: boolean }) => <>{children}</>,
  TooltipContent: ({ children }: { children: React.ReactNode }) => (
    <span data-testid="tooltip-content">{children}</span>
  ),
  TooltipProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
}));

// ─── Mock usePostHogMetrics ────────────────────────────────────────────────────
jest.mock("@/legacy/to-port/components/admin/metrics/useMetrics", () => ({
  usePostHogMetrics: jest.fn(() => ({
    metrics: {
      funnel: {
        steps: [
          { key: "visitors", label: "Visitors", count: 18557, conversionRate: null, conversionOf: null },
          { key: "voters", label: "Voters", count: 753, conversionRate: 4.1, conversionOf: "visitors" },
          { key: "signups", label: "Sign-ups", count: 251, conversionRate: 33.3, conversionOf: "voters" },
          { key: "sharers", label: "Sharers", count: 42, conversionRate: 5.6, conversionOf: "voters" },
        ],
      },
    },
    isLoading: false,
    error: undefined,
  })),
}));

// ─── Import after mocks ────────────────────────────────────────────────────────
import { ConversionFunnel } from "../ConversionFunnel";

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("ConversionFunnel", () => {
  it("renders the section heading", () => {
    render(<ConversionFunnel duration={30} />);
    expect(screen.getByText("Conversion Funnel")).toBeInTheDocument();
  });

  it("renders the 'Visitors' step label", () => {
    render(<ConversionFunnel duration={30} />);
    expect(screen.getByText("Visitors")).toBeInTheDocument();
  });

  it("renders the formatted Visitors count '18,557'", () => {
    render(<ConversionFunnel duration={30} />);
    expect(screen.getByText("18,557")).toBeInTheDocument();
  });

  it("renders the 'Voters' step label", () => {
    render(<ConversionFunnel duration={30} />);
    expect(screen.getByText("Voters")).toBeInTheDocument();
  });

  it("renders the Voters conversion as '4.1% of visitors'", () => {
    render(<ConversionFunnel duration={30} />);
    expect(screen.getByText("4.1% of visitors")).toBeInTheDocument();
  });

  it("renders all four step labels", () => {
    render(<ConversionFunnel duration={30} />);
    expect(screen.getByText("Visitors")).toBeInTheDocument();
    expect(screen.getByText("Voters")).toBeInTheDocument();
    expect(screen.getByText("Sign-ups")).toBeInTheDocument();
    expect(screen.getByText("Sharers")).toBeInTheDocument();
  });

  it("renders the Sign-ups conversion as '33.3% of voters'", () => {
    render(<ConversionFunnel duration={30} />);
    expect(screen.getByText("33.3% of voters")).toBeInTheDocument();
  });

  it("renders the Sharers conversion measured against voters, not sign-ups", () => {
    render(<ConversionFunnel duration={30} />);
    // sharers/voters = 5.6% — must read "of voters", never imply Sign-ups → Sharers
    expect(screen.getByText("5.6% of voters")).toBeInTheDocument();
  });

  it("renders the Sharers footnote pointing to the Nominations panel (no false DB cross-check claim)", () => {
    render(<ConversionFunnel duration={30} />);
    expect(
      screen.getByText("Per-campaign share records in the Nominations panel")
    ).toBeInTheDocument();
  });

  it("does NOT show a conversion indicator above the first step (Visitors)", () => {
    render(<ConversionFunnel duration={30} />);
    // There should be exactly 3 conversion indicators (for steps 2,3,4)
    // and none for the first step which has conversionFromPrev: null
    const conversionIndicators = screen.getAllByText(/\d+\.\d+%/);
    expect(conversionIndicators).toHaveLength(3);
  });
});

// ─── Loading state ─────────────────────────────────────────────────────────────
describe("ConversionFunnel — loading", () => {
  beforeEach(() => {
    const { usePostHogMetrics } = require("@/legacy/to-port/components/admin/metrics/useMetrics");
    (usePostHogMetrics as jest.Mock).mockReturnValue({
      metrics: undefined,
      isLoading: true,
      error: undefined,
    });
  });

  it("renders skeleton bars while loading", () => {
    render(<ConversionFunnel duration={30} />);
    // Still shows heading
    expect(screen.getByText("Conversion Funnel")).toBeInTheDocument();
    // No step labels during loading
    expect(screen.queryByText("Visitors")).not.toBeInTheDocument();
  });
});

// ─── Error state ───────────────────────────────────────────────────────────────
describe("ConversionFunnel — error", () => {
  beforeEach(() => {
    const { usePostHogMetrics } = require("@/legacy/to-port/components/admin/metrics/useMetrics");
    (usePostHogMetrics as jest.Mock).mockReturnValue({
      metrics: undefined,
      isLoading: false,
      error: new Error("PostHog unavailable"),
    });
  });

  it("renders the error message", () => {
    render(<ConversionFunnel duration={30} />);
    expect(screen.getByText("PostHog unavailable")).toBeInTheDocument();
  });
});

// ─── Empty state ───────────────────────────────────────────────────────────────
describe("ConversionFunnel — empty", () => {
  beforeEach(() => {
    const { usePostHogMetrics } = require("@/legacy/to-port/components/admin/metrics/useMetrics");
    (usePostHogMetrics as jest.Mock).mockReturnValue({
      metrics: { funnel: { steps: [] } },
      isLoading: false,
      error: undefined,
    });
  });

  it("renders empty state message", () => {
    render(<ConversionFunnel duration={30} />);
    expect(
      screen.getByText("No funnel data for this period.")
    ).toBeInTheDocument();
  });
});
