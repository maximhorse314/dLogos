/**
 * NominationsTakingOff — render test
 *
 * Mocks:
 *  - useNominationsMomentum  → returns one fixture item (Richard Heart)
 *  - GoldRingAvatar          → simple <img> stub (avoids React.useState in jsdom)
 *  - recharts                → lightweight stubs so ResponsiveContainer doesn't
 *                              throw "width/height 0" in jsdom
 */

import "@testing-library/jest-dom";
import React from "react";
import { render, screen } from "@testing-library/react";

// ─── Mock recharts ─────────────────────────────────────────────────────────────
// ResponsiveContainer reads DOM width (0 in jsdom) and throws a warning that
// can bubble into errors. Replace every recharts export we use with no-ops.
jest.mock("recharts", () => {
  const React = require("react");
  return {
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) => (
      <div data-testid="sparkline-container">{children}</div>
    ),
    LineChart: ({ children }: { children: React.ReactNode }) => (
      <div>{children}</div>
    ),
    Line: () => null,
  };
});

// ─── Mock GoldRingAvatar ───────────────────────────────────────────────────────
// V3Primitives uses React.useState (fine in RTL), but mocking keeps the test
// isolated from any future heavy deps added to that module.
jest.mock("@/components/v3", () => ({
  GoldRingAvatar: ({ name }: { name: string }) => (
    <img alt={name} data-testid="gold-ring-avatar" />
  ),
}));

// ─── Mock @/utils/auth ─────────────────────────────────────────────────────────
// The "who shared" drill-down sends the admin token via getFEAccessToken. The
// real module initializes frontendAuthService at import time, which throws in
// jsdom — mock it so the component module loads cleanly.
jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn().mockResolvedValue(null) }));

// ─── Mock useNominationsMomentum ───────────────────────────────────────────────
const RICHARD_HEART_FIXTURE = {
  podcastId: "pod-1",
  podcastName: "The BTC Show",
  podcastSlug: "the-btc-show",
  nomineeProfileId: "prof-1",
  nomineeSlug: "richard-heart",
  xHandle: "@richardheart",
  nomineeName: "Richard Heart",
  nomineeImageUrl: null,
  votesTotal: 50,
  votesWindow: 12,
  votesPrevWindow: 6,
  pctChange: 100,
  firstVoteAt: "2026-06-01T00:00:00Z",
  sharedCount: 3,
  sparkline: [{ date: "2026-06-15", value: 2 }],
  nominationUrl: "/podcasts/x/guests/richard-heart",
};

jest.mock("@/legacy/to-port/components/admin/metrics/useMetrics", () => ({
  useNominationsMomentum: jest.fn(() => ({
    items: [RICHARD_HEART_FIXTURE],
    error: null,
    isLoading: false,
  })),
}));

// ─── Import after mocks ────────────────────────────────────────────────────────
import { NominationsTakingOff } from "../NominationsTakingOff";

// ─── Tests ────────────────────────────────────────────────────────────────────

describe("NominationsTakingOff", () => {
  it("renders the section heading", () => {
    render(<NominationsTakingOff days={14} />);
    expect(
      screen.getByText("Nominations Taking Off")
    ).toBeInTheDocument();
  });

  it("renders the nominee name 'Richard Heart'", () => {
    render(<NominationsTakingOff days={14} />);
    expect(screen.getByText("Richard Heart")).toBeInTheDocument();
  });

  it("renders the vote total '50'", () => {
    render(<NominationsTakingOff days={14} />);
    // votesTotal.toLocaleString() → "50" in node locale
    expect(screen.getByText("50")).toBeInTheDocument();
  });

  it("renders the podcast name", () => {
    render(<NominationsTakingOff days={14} />);
    expect(screen.getByText("The BTC Show")).toBeInTheDocument();
  });

  it("renders the 'Who shared' button for xHandle nominees", () => {
    render(<NominationsTakingOff days={14} />);
    expect(
      screen.getByRole("button", { name: /who shared Richard Heart/i })
    ).toBeInTheDocument();
  });

  it("renders the GoldRingAvatar stub", () => {
    render(<NominationsTakingOff days={14} />);
    expect(screen.getByTestId("gold-ring-avatar")).toBeInTheDocument();
  });

  it("renders the nomination link with correct href", () => {
    render(<NominationsTakingOff days={14} />);
    const link = screen.getByRole("link", { name: "Richard Heart" });
    expect(link).toHaveAttribute("href", "/podcasts/x/guests/richard-heart");
  });

  it("renders the sparkline container", () => {
    render(<NominationsTakingOff days={14} />);
    expect(screen.getByTestId("sparkline-container")).toBeInTheDocument();
  });

  it("shows velocity subcaption with correct days", () => {
    render(<NominationsTakingOff days={7} />);
    expect(
      screen.getByText("Most votes in the last 7d")
    ).toBeInTheDocument();
  });
});
