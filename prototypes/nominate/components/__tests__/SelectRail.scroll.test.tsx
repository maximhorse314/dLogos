import { createRef } from "react";
import { fireEvent, render } from "@testing-library/react";
import { SelectRail, type RailItem } from "../SelectRail";

/*
 * A drifting rail scrolled by the fan must become a still list. While it
 * drifted, each column sat at its own point in its lap (one pulled up by up
 * to half its height), so native scrolling ran one column out thousands of
 * pixels before the other, and the doubled copy repeated the long one.
 */

const ITEMS: RailItem[] = Array.from({ length: 12 }, (_, i) => ({
  key: `p${i}`,
  name: `Person ${i}`,
  meta: null,
  src: "",
  initials: "P",
}));

function renderRail(query = "") {
  return render(
    <SelectRail
      side="speaker"
      label="Speakers"
      placeholder="Search"
      searchLabel="Search speakers"
      query={query}
      onQuery={() => {}}
      items={ITEMS}
      onPick={() => {}}
      settled={false}
      inputRef={createRef<HTMLInputElement>()}
      tab="trending"
      onTab={() => {}}
      emptyFavorites=""
      pulse={false}
      pulseKey={0}
    />,
  );
}

const tracks = (c: HTMLElement) => Array.from(c.querySelectorAll<HTMLElement>(".railTrack"));
const body = (c: HTMLElement) => c.querySelector(".railBody") as HTMLElement;

it("drifts with a doubled copy at rest", () => {
  const { container } = renderRail();
  const t = tracks(container);
  expect(t).toHaveLength(2);
  for (const track of t) {
    expect(track.className).not.toContain("railTrackStill");
    expect(track.querySelectorAll(".railHalf")).toHaveLength(2);
  }
});

it("becomes a still, single-copy list once the fan scrolls it", () => {
  const { container } = renderRail();
  fireEvent.scroll(body(container), { target: { scrollTop: 400 } });
  const t = tracks(container);
  for (const track of t) {
    expect(track.className).toContain("railTrackStill");
    expect(track.querySelectorAll(".railHalf")).toHaveLength(1);
  }
  // Every item appears exactly once across both columns.
  const names = Array.from(container.querySelectorAll("button[aria-label^='Pick Person']")).map((b) =>
    b.getAttribute("aria-label"),
  );
  expect(names).toHaveLength(ITEMS.length);
  expect(new Set(names).size).toBe(ITEMS.length);
});

it("shows search results once, however many there are", () => {
  const { container } = renderRail("person");
  for (const track of tracks(container)) {
    expect(track.querySelectorAll(".railHalf")).toHaveLength(1);
  }
});
