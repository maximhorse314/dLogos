import React from "react";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActivityFeedDialog } from "../ActivityFeedDialog";
import type { GlobalActivity } from "@/lib/activity/types";

/**
 * The App Router activity dialog keeps the Pages `ActivityModal`'s pledge
 * contract (`components/explore/__tests__/activityModal.pledged.test.tsx`):
 * a pledge row reads "pledged for", and the "Pledged" tab gates on the ROWS
 * (an empty array with pledging off must not show it) and is never fetched.
 * Plus the feed read it now makes itself: the `loadActivityFeed` Server Action.
 */

const actor = { name: "anonymous_49", image_url: null, x_handle: null };

const pledgeRow: GlobalActivity = {
  id: "pledge-1",
  type: "pledge",
  actor,
  target: "Michael Levin",
  target_handle: "@drmichaellevin",
  podcast_name: "Dwarkesh Podcast",
  podcast_slug: "dwarkesh-podcast",
  detail: null,
  created_at: new Date().toISOString(),
  pledge_amount_cents: 2500,
};

const boostRow: GlobalActivity = {
  id: "boost-1",
  type: "pledge",
  boosted: true,
  actor,
  target: "Michael Levin",
  target_handle: "@drmichaellevin",
  podcast_name: "Dwarkesh Podcast",
  podcast_slug: "dwarkesh-podcast",
  detail: null,
  created_at: new Date().toISOString(),
  boost_amount_cents: 5000,
};

const fetchMock = jest.fn();
jest.mock("../dialogActions", () => ({ loadActivityFeed: (...a: unknown[]) => fetchMock(...a) }));

function renderDialog(props: Partial<React.ComponentProps<typeof ActivityFeedDialog>> = {}) {
  return render(<ActivityFeedDialog onClose={() => {}} podcastId="pod-1" {...props} />);
}

/** Lets the feed read resolve inside act (its state update lands after a few microtasks). */
const settle = () => act(async () => {
  await new Promise((resolve) => setTimeout(resolve, 0));
});

function tabLabels(): string[] {
  const row = document.querySelector("div[class*='gap-1.5']") as HTMLElement;
  return Array.from(row.querySelectorAll("button")).map((b) => b.textContent ?? "");
}

beforeEach(() => {
  // jsdom implements window.scrollTo but not the element method the dialog uses.
  if (!Element.prototype.scrollTo) {
    Element.prototype.scrollTo = jest.fn() as unknown as Element["scrollTo"];
  }
  (global as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class {
    observe() {}
    disconnect() {}
  };
  fetchMock.mockReset();
  fetchMock.mockResolvedValue({ success: true, data: { activities: [], has_more: false, next_cursor: null } });
});

afterEach(cleanup);

describe("ActivityFeedDialog", () => {
  it("reads the show's feed through loadActivityFeed, chronological, 30 at a time", async () => {
    renderDialog();
    await settle();
    expect(fetchMock).toHaveBeenCalledWith({ limit: 30, cursor: null, type: undefined, podcastId: "pod-1" });
  });

  it("says \"pledged for\", never \"pledged to\"", async () => {
    const { baseElement } = renderDialog({ pledgeActivities: [pledgeRow] });
    await screen.findByText("anonymous_49");
    expect(baseElement.textContent).toContain("pledged for");
    expect(baseElement.textContent).not.toContain("pledged to");
  });

  it("shows a Pledged tab, before Boosted, when there are pledge rows", async () => {
    renderDialog({ pledgeActivities: [pledgeRow], boostActivities: [boostRow] });
    await settle();
    const labels = tabLabels();
    expect(labels).toContain("Pledged");
    expect(labels.indexOf("Pledged")).toBeLessThan(labels.indexOf("Boosted"));
  });

  it("hides the Pledged tab when no pledge rows are fed in (pledging UI off)", async () => {
    renderDialog({ pledgeActivities: [], boostActivities: [boostRow] });
    await settle();
    expect(tabLabels()).not.toContain("Pledged");
    cleanup();

    // And when the prop is absent entirely.
    renderDialog({ boostActivities: [boostRow] });
    await settle();
    expect(tabLabels()).not.toContain("Pledged");
  });

  it("filters to pledge activity only, and never asks the server for it", async () => {
    const user = userEvent.setup();
    renderDialog({ pledgeActivities: [pledgeRow], boostActivities: [boostRow] });
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Pledged" }));

    const rows = document.querySelectorAll("a[href*='/podcasts/']");
    expect(rows).toHaveLength(1);
    expect(within(rows[0] as HTMLElement).getByText("Pledge")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls.some(([input]) => input.type === "pledged")).toBe(false);
  });

  it("refetches from the top with the type when a server tab is picked", async () => {
    const user = userEvent.setup();
    renderDialog();
    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Votes" }));

    await settle();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][0]).toMatchObject({ type: "vote", cursor: null });
  });
});
