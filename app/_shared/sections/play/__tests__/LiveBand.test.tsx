import React from "react";
import { act, render, screen } from "@testing-library/react";
import { LIVE_WINDOW_MS, isLive, newestActivity } from "@/lib/play/liveBand";
import type { V3Activity } from "@/lib/podcast/v3Types";
import { LiveBand } from "../LiveBand";

jest.mock("next/image", () => ({ __esModule: true, default: () => <span data-image /> }));

const row = (id: string, createdAt: string): V3Activity => ({
  id,
  type: "vote",
  actor: { name: `Fan ${id}`, handle: "", avatar: "" },
  target: "Michael Saylor",
  createdAt,
});

describe("the live band's rules", () => {
  it("finds the newest row by its timestamp, not its place in the list (boosts are appended after votes)", () => {
    const rows = [row("vote", "2026-09-20T10:00:00Z"), row("boost", "2026-09-27T10:00:00Z"), row("bad", "Sep 12")];
    expect(newestActivity(rows)?.id).toBe("boost");
  });

  it("calls it live only while the newest row is under two days old", () => {
    const now = Date.parse("2026-09-28T10:00:00Z");
    expect(isLive(row("a", new Date(now - LIVE_WINDOW_MS + 60_000).toISOString()), now)).toBe(true);
    expect(isLive(row("a", new Date(now - LIVE_WINDOW_MS - 60_000).toISOString()), now)).toBe(false);
    expect(isLive(null, now)).toBe(false);
  });
});

describe("LiveBand", () => {
  it("renders nothing for a page with no activity", () => {
    const { container } = render(<LiveBand activities={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("sits still on a quiet page once mounted, with no status label, and offers the full list", async () => {
    render(<LiveBand activities={[row("old", "2020-01-01T00:00:00Z")]} allActivity={{ attrs: { "data-dialog": "activity" } }} />);
    await act(async () => {});
    expect(document.querySelector("[data-live-band]")).toHaveAttribute("data-live-band", "latest");
    expect(document.querySelector("[data-live-sweep]")).toBeNull();
    expect(screen.queryByText("Latest")).toBeNull();
    expect(screen.getByRole("button", { name: "All activity" })).toHaveAttribute("data-dialog", "activity");
  });

  it("links All activity to a section when the page scrolls there", () => {
    render(<LiveBand activities={[row("old", "2020-01-01T00:00:00Z")]} allActivity={{ href: "#activity" }} />);
    expect(screen.getByRole("link", { name: "All activity" })).toHaveAttribute("href", "#activity");
  });

  it("offers Share on a chip only where the page can share it", () => {
    const { unmount } = render(<LiveBand activities={[row("a", "2020-01-01T00:00:00Z")]} />);
    expect(screen.queryAllByTitle("Share")).toHaveLength(0);
    unmount();
    render(<LiveBand activities={[row("a", "2020-01-01T00:00:00Z")]} shareAttrs={() => ({ "data-dialog": "share" })} />);
    const buttons = screen.getAllByTitle("Share");
    expect(buttons.length).toBeGreaterThan(0);
    expect(buttons[0]).toHaveAttribute("data-dialog", "share");
  });

  it("runs its light when the newest row is fresh, still with no status label", async () => {
    render(<LiveBand activities={[row("new", new Date().toISOString())]} />);
    await act(async () => {});
    expect(document.querySelector("[data-live-band]")).toHaveAttribute("data-live-band", "live");
    expect(document.querySelector("[data-live-sweep]")).not.toBeNull();
    expect(screen.queryByText("Live")).toBeNull();
  });

  it("marks itself as the slot the machine joins onto when attached", () => {
    render(<LiveBand activities={[row("a", "2020-01-01T00:00:00Z")]} attached />);
    expect(document.querySelector("[data-live-band-slot]")).not.toBeNull();
  });
});
