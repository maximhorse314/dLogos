import React from "react";
import { render, screen } from "@testing-library/react";
import { formatCount } from "@/utils/utils";
import { EpisodeStatsStrip } from "../EpisodeStatsStrip";

describe("formatCount", () => {
  test.each([
    [0, "0"],
    [489, "489"],
    [315_000, "315K"],
    [1_110_044, "1.1M"],
    [2_700_000, "2.7M"],
  ])("formatCount(%p) → %p", (n, expected) => {
    expect(formatCount(n as number)).toBe(expected);
  });
});

describe("EpisodeStatsStrip", () => {
  test("renders compact counts with descriptive tooltips", () => {
    render(
      <EpisodeStatsStrip
        stats={{ favorites: 1_110_044, watchlist: 315_000, notes: 489 }}
        rating={{ average: 4.6, count: 27 }}
      />
    );
    expect(screen.getByText("1.1M")).toBeInTheDocument();
    expect(screen.getByText("315K")).toBeInTheDocument();
    expect(screen.getByText("489")).toBeInTheDocument();
    expect(screen.getByText("4.6")).toBeInTheDocument();
    expect(screen.getByLabelText("Favorited by 1,110,044 fans")).toBeInTheDocument();
    expect(screen.getByLabelText("On 315,000 listen-later lists")).toBeInTheDocument();
  });

  test("hides zero-count items but always shows favorites", () => {
    render(
      <EpisodeStatsStrip
        stats={{ favorites: 0, watchlist: 0, notes: 0 }}
        rating={{ average: null, count: 0 }}
      />
    );
    expect(screen.getByLabelText(/favorited by 0 fans/i)).toBeInTheDocument();
    expect(screen.queryByLabelText(/listen-later/i)).toBeNull();
    expect(screen.queryByText("4.6")).toBeNull();
  });
});
