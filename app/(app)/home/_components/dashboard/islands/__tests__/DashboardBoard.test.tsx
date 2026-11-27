import { render, screen } from "@testing-library/react";
import type { Campaign } from "../../lib/types";
import type { PledgeInput } from "../../lib/fanDataLogic";

// The fan's pledges: read on the server for a verified backer (`serverPledges`), so the Pledges cell shows
// the amount in the first paint and the island sends no pledge read; without them the island reads them
// with the fan's token, as before.

const loadMyPledges = jest.fn();
jest.mock("@/app/_shared/pledges/actions", () => ({ loadMyPledges: (...a: unknown[]) => loadMyPledges(...a) }));
const getFEAccessToken = jest.fn(async () => "fan-token");
jest.mock("@/utils/auth", () => ({ getFEAccessToken: () => getFEAccessToken() }));

import { DashboardBoard } from "../DashboardBoard";

const campaign = {
  id: "show-1:person-1",
  podcastId: "show-1",
  nomineeProfileId: "person-1",
  guestName: "Ada Lovelace",
  guestImageUrl: null,
  podcastName: "The Show",
  podcastImageUrl: "",
  href: "/podcasts/the-show/guests/ada",
  votes: 3,
  votesKnown: true,
  votedOn: null,
  steps: { voted: true, commented: false, topic: false, shared: false, boosted: false, pledged: false },
  stepsKnown: true,
} as Campaign;

const standing: PledgeInput = { podcast_id: "show-1", nominee_profile_id: "person-1", status: "pending", conditional_status: "none", created_at: "2026-10-20T10:00:00.000Z", total_amount_cents: 12000 };
const pledgesCell = () => screen.getByRole("button", { name: /pledges/i });

function board(serverPledges: Parameters<typeof DashboardBoard>[0]["serverPledges"]) {
  return render(
    <DashboardBoard firstName="Ada" campaigns={[campaign]} episodes={[]} pledgingUi empty={false} serverPledges={serverPledges} activity={{}} updates={null}>
      {null}
    </DashboardBoard>,
  );
}

beforeEach(() => jest.clearAllMocks());

describe("DashboardBoard pledges", () => {
  it("server pledges: no browser read, and the island folds them in from the first render", async () => {
    board([standing]);
    await new Promise((r) => setTimeout(r, 0));
    expect(getFEAccessToken).not.toHaveBeenCalled();
    expect(loadMyPledges).not.toHaveBeenCalled();
    expect(pledgesCell().getAttribute("aria-label")).toBe("Open your pledges");
  });

  it("no server pledges: the island reads them with the fan's token, as before", async () => {
    loadMyPledges.mockResolvedValueOnce({ success: true, data: [standing] });
    board(null);
    expect(pledgesCell().getAttribute("aria-label")).toBe("Pledges: coming soon");
    await screen.findByRole("button", { name: "Open your pledges" });
    expect(loadMyPledges).toHaveBeenCalledWith("fan-token");
  });
});
