import { render, screen } from "@testing-library/react";
import { FAVORITES_CTA_LABEL, RailTiles, type RailTile } from "../RailTiles";

/*
 * The Favorites tab's "Pick your favorites" (PairStage/SelectRail's `favoritesCta`):
 * signed in only, never on a search; under the empty copy when the tab is empty and
 * quieter under the tiles once it has some.
 */

const tile: RailTile = { key: "naval", name: "Naval", meta: null, src: "", initials: "N" };
const base = { side: "speaker" as const, searching: false, emptyCopy: "Speakers you pick show up here.", failed: false };

describe("RailTiles on the Favorites tab", () => {
  it("offers the CTA under the empty copy, signed in", () => {
    render(<RailTiles {...base} items={[]} favorites favoritesCta />);
    expect(screen.getByText("Speakers you pick show up here.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: FAVORITES_CTA_LABEL })).toHaveAttribute("data-favorites-cta");
  });

  it("offers it again under the tiles once there are favorites", () => {
    render(<RailTiles {...base} items={[tile]} favorites favoritesCta />);
    expect(screen.getByRole("button", { name: "Pick Naval" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: FAVORITES_CTA_LABEL })).toBeInTheDocument();
  });

  it("has no CTA signed out, on a search, or on another tab", () => {
    const { rerender } = render(<RailTiles {...base} items={[]} favorites favoritesCta={false} />);
    expect(screen.queryByRole("button", { name: FAVORITES_CTA_LABEL })).toBeNull();
    rerender(<RailTiles {...base} searching items={[]} favorites favoritesCta />);
    expect(screen.queryByRole("button", { name: FAVORITES_CTA_LABEL })).toBeNull();
    rerender(<RailTiles {...base} items={[tile]} favoritesCta />);
    expect(screen.queryByRole("button", { name: FAVORITES_CTA_LABEL })).toBeNull();
  });
});

/* A column of 4+ loops over a second copy while the rail drifts (6d93160f2). */
describe("RailTiles copies", () => {
  const many: RailTile[] = Array.from({ length: 8 }, (_, i) => ({ ...tile, key: `p${i}`, name: `P${i}` }));

  it("loops a long column over a hidden second copy while drifting", () => {
    const { container } = render(<RailTiles {...base} items={many} />);
    expect(container.querySelectorAll("[data-pick='p0']")).toHaveLength(2);
  });

  it("renders a searched list once: repeated results read as duplicated data", () => {
    const { container } = render(<RailTiles {...base} searching items={many} />);
    expect(container.querySelectorAll("[data-pick='p0']")).toHaveLength(1);
  });
});

