import { render, screen } from "@testing-library/react";
import { UpdatesPanel } from "../sections";
import { UPDATE_ROWS } from "../lib/fanDataLogic";
import type { Campaign, UpdateRow } from "../lib/types";

// The updates panel is its own boundary, so a fixed frame: always UPDATE_ROWS rows (the updates, then
// hidden fillers), whatever the feed holds, and its empty state inside that frame when there are none.

const campaign = { id: "show-1:person-1", href: "/podcasts/show/guests/person" } as Campaign;
const update = (i: number): UpdateRow => ({
  id: `u${i}`,
  kind: "vote",
  actorName: `Fan ${i}`,
  text: "voted for this nomination",
  campaignId: campaign.id,
  timeAgo: `${i}h`,
});

const rows = (container: HTMLElement) => container.querySelectorAll("li");
const fillers = (container: HTMLElement) => container.querySelectorAll("li[aria-hidden=\"true\"]");

describe("UpdatesPanel", () => {
  it("keeps its frame and shows the empty state when there are no updates", () => {
    const { container } = render(<UpdatesPanel updates={[]} campaigns={[campaign]} />);
    expect(screen.getByRole("heading", { name: "Updates on your campaigns" })).toBeTruthy();
    expect(screen.getByText("No updates yet")).toBeTruthy();
    expect(rows(container)).toHaveLength(UPDATE_ROWS);
    expect(fillers(container)).toHaveLength(UPDATE_ROWS);
  });

  it("fills the frame under the updates it has", () => {
    const { container } = render(<UpdatesPanel updates={[update(1), update(2), update(3)]} campaigns={[campaign]} />);
    expect(screen.queryByText("No updates yet")).toBeNull();
    expect(rows(container)).toHaveLength(UPDATE_ROWS);
    expect(fillers(container)).toHaveLength(UPDATE_ROWS - 3);
    expect(screen.getByText("Fan 1 voted for this nomination").closest("a")?.getAttribute("href")).toBe(campaign.href);
  });

  it("never grows past the frame", () => {
    const many = Array.from({ length: UPDATE_ROWS + 3 }, (_, i) => update(i));
    const { container } = render(<UpdatesPanel updates={many} campaigns={[campaign]} />);
    expect(rows(container)).toHaveLength(UPDATE_ROWS);
    expect(fillers(container)).toHaveLength(0);
  });
});
