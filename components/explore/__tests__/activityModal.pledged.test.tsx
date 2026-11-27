import React from "react";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ActivityModal } from "../ActivityModal";
import { usePaginatedActivity, type GlobalActivity } from "@/hooks/useGlobalActivity";

/**
 * The live-activity modal's PLEDGE surface (verb + tab).
 *
 * Two claims worth pinning, both invisible to the type checker:
 *
 * 1. A pledge row reads "pledged for", parallel to a vote's "voted for".
 *    "pledged to <name> on <show>" said the money went to the person.
 *
 * 2. The "Pledged" tab gates on the ROWS, not on the prop. The guest page always
 *    passes `pledgeActivities` (an array), and it is the QUERY behind it that is
 *    gated on `usePledgingUiEnabled` — so with pledging off the array is empty
 *    and the tab must not render at all. A tab that opens onto "No pledges yet"
 *    in production is the failure this test exists to catch.
 */

jest.mock("@/hooks/useGlobalActivity", () => ({
  usePaginatedActivity: jest.fn(),
}));

const mockPaginatedActivity = usePaginatedActivity as unknown as jest.Mock;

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
} as GlobalActivity;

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
} as GlobalActivity;

function renderModal(props: Partial<React.ComponentProps<typeof ActivityModal>> = {}) {
  return render(
    <ActivityModal open onClose={() => {}} podcastId="pod-1" {...props} />,
  );
}

function tabLabels(): string[] {
  const row = document.querySelector("div[class*='gap-1.5']") as HTMLElement;
  return Array.from(row.querySelectorAll("button")).map((b) => b.textContent ?? "");
}

beforeEach(() => {
  // jsdom implements window.scrollTo but not the element method the modal uses
  // to reset its list on a filter change.
  if (!Element.prototype.scrollTo) {
    Element.prototype.scrollTo = jest.fn() as unknown as Element["scrollTo"];
  }
  mockPaginatedActivity.mockReturnValue({
    activities: [],
    hasMore: false,
    isLoading: false,
    isLoadingMore: false,
    loadMore: jest.fn(),
  });
});

describe("ActivityModal pledge rows", () => {
  it("says \"pledged for\", never \"pledged to\"", () => {
    const { baseElement } = renderModal({ pledgeActivities: [pledgeRow] });

    expect(baseElement.textContent).toContain("pledged for");
    expect(baseElement.textContent).not.toContain("pledged to");
  });

  it("shows a Pledged tab, before Boosted, when there are pledge rows", () => {
    renderModal({ pledgeActivities: [pledgeRow], boostActivities: [boostRow] });

    const labels = tabLabels();
    expect(labels).toContain("Pledged");
    expect(labels.indexOf("Pledged")).toBeLessThan(labels.indexOf("Boosted"));
  });

  it("hides the Pledged tab when no pledge rows are fed in (pledging UI off)", () => {
    renderModal({ pledgeActivities: [], boostActivities: [boostRow] });
    expect(tabLabels()).not.toContain("Pledged");
    cleanup();

    // And when the prop is absent entirely (every other caller of the modal).
    renderModal({ boostActivities: [boostRow] });
    expect(tabLabels()).not.toContain("Pledged");
  });

  it("filters to pledge activity only, and never asks the server for it", async () => {
    const user = userEvent.setup();
    renderModal({ pledgeActivities: [pledgeRow], boostActivities: [boostRow] });

    await user.click(screen.getByRole("button", { name: "Pledged" }));

    const rows = document.querySelectorAll("a[href*='/podcasts/']");
    expect(rows).toHaveLength(1);
    expect(within(rows[0] as HTMLElement).getByText("Pledge")).toBeInTheDocument();

    // The tab is client-only: the paginated fetch is disabled while it is active.
    expect(mockPaginatedActivity).toHaveBeenLastCalledWith(
      expect.objectContaining({ typeFilter: "pledged", enabled: false }),
    );
  });
});
