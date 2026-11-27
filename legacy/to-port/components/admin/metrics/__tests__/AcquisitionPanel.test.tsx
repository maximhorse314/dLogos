/**
 * AcquisitionPanel — render test
 *
 * Mocks:
 *  - recharts (stubs all chart primitives to plain divs)
 *  - usePostHogMetrics → returns fixture acquisition data
 */

import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";

// ─── Mock recharts ─────────────────────────────────────────────────────────────
jest.mock("recharts", () => ({
  ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="responsive-container">{children}</div>
  ),
  AreaChart: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="area-chart">{children}</div>
  ),
  Area: () => <div data-testid="area" />,
  LineChart: ({ children }: { children: React.ReactNode }) => (
    <div data-testid="line-chart">{children}</div>
  ),
  Line: () => <div data-testid="line" />,
  XAxis: () => <div data-testid="x-axis" />,
  YAxis: () => <div data-testid="y-axis" />,
  Tooltip: () => <div data-testid="tooltip" />,
  CartesianGrid: () => <div data-testid="cartesian-grid" />,
}));

// ─── Mock usePostHogMetrics ────────────────────────────────────────────────────
jest.mock("@/legacy/to-port/components/admin/metrics/useMetrics", () => ({
  usePostHogMetrics: jest.fn(() => ({
    metrics: {
      acquisition: {
        sources: [
          { source: "ig", people: 24877 },
          { source: "fb", people: 4735 },
        ],
        referrers: [{ domain: "instagram.com", people: 12637 }],
        dailyTraffic: [
          { date: "2026-06-15", pageviews: 598, visitors: 490 },
        ],
        topPodcasts: [{ podcastId: "abcdef12-3456", votes: 120 }],
      },
    },
    isLoading: false,
    error: undefined,
  })),
}));

// ─── Import after mocks ────────────────────────────────────────────────────────
import { AcquisitionPanel } from "../AcquisitionPanel";

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("AcquisitionPanel", () => {
  it("renders the section heading", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("Acquisition & Traffic")).toBeInTheDocument();
  });

  it("renders the utm source 'ig'", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("ig")).toBeInTheDocument();
  });

  it("renders the formatted people count '24,877' for ig", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("24,877")).toBeInTheDocument();
  });

  it("renders the referrer domain 'instagram.com'", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("instagram.com")).toBeInTheDocument();
  });

  it("renders the shortened podcast id 'abcdef12'", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("abcdef12")).toBeInTheDocument();
  });

  it("renders the 'Daily visitors' card title", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("Daily visitors")).toBeInTheDocument();
  });

  it("renders the 'Top sources' card title", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("Top sources")).toBeInTheDocument();
  });

  it("renders the 'Top referrers' card title", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("Top referrers")).toBeInTheDocument();
  });

  it("renders the 'Top podcasts by votes' card title", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("Top podcasts by votes")).toBeInTheDocument();
  });

  it("renders '120 votes' for the top podcast", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("120 votes")).toBeInTheDocument();
  });

  it("renders the 'by podcast id' muted note", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("by podcast id")).toBeInTheDocument();
  });

  it("renders the recharts ResponsiveContainer for the chart", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByTestId("responsive-container")).toBeInTheDocument();
  });
});

// ─── Loading state ─────────────────────────────────────────────────────────────
describe("AcquisitionPanel — loading", () => {
  beforeEach(() => {
    const { usePostHogMetrics } = require("@/legacy/to-port/components/admin/metrics/useMetrics");
    (usePostHogMetrics as jest.Mock).mockReturnValue({
      metrics: undefined,
      isLoading: true,
      error: undefined,
    });
  });

  it("still renders the section heading while loading", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("Acquisition & Traffic")).toBeInTheDocument();
  });

  it("does not show source data while loading", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.queryByText("ig")).not.toBeInTheDocument();
  });
});

// ─── Error state ───────────────────────────────────────────────────────────────
describe("AcquisitionPanel — error", () => {
  beforeEach(() => {
    const { usePostHogMetrics } = require("@/legacy/to-port/components/admin/metrics/useMetrics");
    (usePostHogMetrics as jest.Mock).mockReturnValue({
      metrics: undefined,
      isLoading: false,
      error: new Error("PostHog unavailable"),
    });
  });

  it("renders the error message", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(screen.getByText("PostHog unavailable")).toBeInTheDocument();
  });
});

// ─── Empty / missing acquisition state ────────────────────────────────────────
describe("AcquisitionPanel — no acquisition data", () => {
  beforeEach(() => {
    const { usePostHogMetrics } = require("@/legacy/to-port/components/admin/metrics/useMetrics");
    (usePostHogMetrics as jest.Mock).mockReturnValue({
      metrics: { acquisition: undefined },
      isLoading: false,
      error: undefined,
    });
  });

  it("renders the empty-state message", () => {
    render(<AcquisitionPanel duration={30} />);
    expect(
      screen.getByText("No acquisition data for this period.")
    ).toBeInTheDocument();
  });
});
