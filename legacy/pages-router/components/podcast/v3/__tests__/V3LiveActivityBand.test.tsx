import React from "react";
import { act, render, screen } from "@testing-library/react";
import { LIVE_WINDOW_MS, V3LiveActivityBand, isLive, newestActivity } from "../V3LiveActivityBand";
import type { V3Activity } from "../types";

const row = (id: string, createdAt: string): V3Activity => ({ id, type: "vote", actor: { name: `Fan ${id}`, handle: "", avatar: "" }, target: "Michael Saylor", createdAt });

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

describe("V3LiveActivityBand", () => {
  it("renders nothing for a page with no activity", () => {
    const { container } = render(<V3LiveActivityBand activities={[]} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("sits still on a quiet page, with no status label, and offers the full list", async () => {
    const onAll = jest.fn();
    render(<V3LiveActivityBand activities={[row("old", "2020-01-01T00:00:00Z")]} onAllActivity={onAll} />);
    await act(async () => {});
    expect(document.querySelector("[data-live-band]")).toHaveAttribute("data-live-band", "latest");
    expect(document.querySelector("[data-live-sweep]")).toBeNull();
    expect(screen.queryByText("Latest")).toBeNull();
    screen.getByRole("button", { name: "All activity" }).click();
    expect(onAll).toHaveBeenCalledTimes(1);
  });

  it("offers Share on a chip only where the page can share it", async () => {
    const { unmount } = render(<V3LiveActivityBand activities={[row("a", "2020-01-01T00:00:00Z")]} />);
    await act(async () => {});
    expect(screen.queryAllByTitle("Share")).toHaveLength(0);
    unmount();
    const onShare = jest.fn();
    render(<V3LiveActivityBand activities={[row("a", "2020-01-01T00:00:00Z")]} onShare={onShare} />);
    await act(async () => {});
    const buttons = screen.getAllByTitle("Share");
    expect(buttons.length).toBeGreaterThan(0);
    buttons[0].click();
    expect(onShare).toHaveBeenCalledTimes(1);
  });

  it("runs its light when the newest row is fresh, still with no status label", async () => {
    render(<V3LiveActivityBand activities={[row("new", new Date().toISOString())]} />);
    await act(async () => {});
    expect(document.querySelector("[data-live-band]")).toHaveAttribute("data-live-band", "live");
    expect(document.querySelector("[data-live-sweep]")).not.toBeNull();
    expect(screen.queryByText("Live")).toBeNull();
  });
});
