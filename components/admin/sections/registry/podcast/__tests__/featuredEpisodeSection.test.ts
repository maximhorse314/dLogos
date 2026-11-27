jest.mock("@/components/admin/seeding/seedClient", () => ({
  submitSaveQueue: jest.fn(async () => "job-1"),
  toSeedClientContext: (ctx: { podcast_id?: string }) => ({ podcast_id: ctx.podcast_id, x_handle: "" }),
}));
jest.mock("@/app/_shared/admin/episodeActions", () => ({ listPodcastEpisodesAction: jest.fn(), episodeBreakdownStatusAction: jest.fn(), requestEpisodeBreakdownAction: jest.fn() }));
jest.mock("@/utils/admin/featuredEpisodeApi", () => ({
  fetchFeaturedForEdit: jest.fn(),
  requestBreakdown: jest.fn(async () => ({ queued: true, already: false })),
}));

import { submitSaveQueue } from "@/components/admin/seeding/seedClient";
import { fetchFeaturedForEdit, requestBreakdown } from "@/utils/admin/featuredEpisodeApi";
import { featuredEpisode } from "../featuredEpisodeSection";

const EP1 = "11111111-1111-4111-8111-111111111111";
const ctx = { podcast_id: "p1", podcast_slug: "jre" };

describe("featured_episode — seed-flow job", () => {
  beforeEach(() => jest.clearAllMocks());

  it("is a job section (no prompt), opt-in, blocked until an episode is picked", () => {
    expect(featuredEpisode.ai).toBeUndefined();
    expect(featuredEpisode.defaultSelected).toBe(false);
    expect(featuredEpisode.job?.validateSetup?.({}, ctx)).toMatch(/Pick/);
    expect(featuredEpisode.job?.validateSetup?.({ picks: JSON.stringify([{ id: EP1, title: "x" }]) }, ctx)).toBeNull();
  });

  it("saves the final featured set through the manage save, then queues the breakdown", async () => {
    const picks = [{ id: EP1, title: "#2521", has_breakdown: false }];
    await featuredEpisode.job!.start({ picks: JSON.stringify(picks) }, ctx, { accessToken: "t" });
    expect(submitSaveQueue).toHaveBeenCalledWith(
      "featured_episode",
      { inserts: [], updates: [{ episodes: picks }], deletes: [] },
      { podcast_id: "p1", x_handle: "" },
      "t",
      false,
    );
    expect(requestBreakdown).toHaveBeenCalledWith(EP1, "t");
  });

  it("doesn't re-run an episode that already has a breakdown (the transcript pass is paid)", async () => {
    await featuredEpisode.job!.start({ picks: JSON.stringify([{ id: EP1, title: "x", has_breakdown: true }]) }, ctx, { accessToken: "t" });
    expect(requestBreakdown).not.toHaveBeenCalled();
  });
});

describe("featured episode — manage loads", () => {
  it("loads the featured set and each pick breakdown (with local list ids) as one item", async () => {
    (fetchFeaturedForEdit as jest.Mock).mockResolvedValue({
      episodes: [
        {
          id: EP1,
          title: "#2521",
          slug: "2521",
          date_published: null,
          transcript_status: "ready",
          has_breakdown: true,
          ai_summary: "S",
          takeaways: [{ text: "T", tags: [], start_ms: null }],
          chapters: [{ title: "Intro", start_ms: 0 }],
          claims: [],
        },
      ],
    });
    const rows = await featuredEpisode.manage!.loadRows(ctx, { accessToken: "t" });
    const breakdown = { id: EP1, title: "#2521", ai_summary: "S", takeaways: [{ text: "T", tags: [], start_ms: null, id: "t0" }], chapters: [{ title: "Intro", start_ms: 0, id: "c0" }], claims: [] };
    expect(rows).toEqual([
      { episodes: [{ id: EP1, title: "#2521", slug: "2521", date_published: null, has_breakdown: true }], breakdowns: [breakdown] },
    ]);
    // What Manage loads must pass the section's own row schema, or an untouched section would block the save —
    // and so must a loaded breakdown once the admin edits it.
    expect(featuredEpisode.review.rowSchema!.safeParse(rows[0]).success).toBe(true);
    const edited = { ...(rows[0] as object), breakdowns: [{ ...breakdown, edited: true }] };
    expect(featuredEpisode.review.rowSchema!.safeParse(edited).success).toBe(true);
  });
});
