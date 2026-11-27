jest.mock("@/app/_shared/admin/hubActions", () => ({ hubPodcastAction: jest.fn() }));

import { hubPodcastAction } from "@/app/_shared/admin/hubActions";
import { podcastHosts } from "../hostsSection";
import { podcastSocials } from "../socialsSection";
import { description } from "../description";

const HOST = "22222222-2222-4222-8222-222222222222";
const ctx = { podcast_id: "p1", podcast_slug: "jre" };
const row = {
  id: "p1",
  description: "A show.",
  social_links: [{ name: "X", url: "https://x.com/jre" }],
  hosts: [{ id: "h1", profile_id: HOST, position: 0, name: "Joe Rogan", slug: "joe-rogan", x_handle: "joerogan", image_url: null }],
};

describe("podcast Manage sections — the row comes from the hub's podcast read", () => {
  beforeEach(() => (hubPodcastAction as jest.Mock).mockReset().mockResolvedValue({ success: true, data: row, error: null }));

  it("loads hosts and socials that pass their own row schemas, from one read for the parallel loads", async () => {
    const [hosts, socials, desc] = await Promise.all([
      podcastHosts.manage!.loadRows(ctx, { accessToken: "t" }),
      podcastSocials.manage!.loadRows(ctx, { accessToken: "t" }),
      description.manage!.loadRows(ctx, { accessToken: "t" }),
    ]);
    expect(hubPodcastAction).toHaveBeenCalledTimes(1);
    expect(hubPodcastAction).toHaveBeenCalledWith("t", "jre");
    expect(hosts).toEqual([{ id: "h1", profile_id: HOST, name: "Joe Rogan", slug: "joe-rogan", x_handle: "joerogan", image_url: null }]);
    expect(podcastHosts.review.rowSchema!.safeParse(hosts[0]).success).toBe(true);
    expect(socials).toEqual([{ social_links: [{ id: "social-0", name: "X", url: "https://x.com/jre" }] }]);
    expect(podcastSocials.review.rowSchema!.safeParse(socials[0]).success).toBe(true);
    expect(desc).toHaveLength(1);
  });

  it("reads again after the last read settles (the post-save reload sees the saved row)", async () => {
    await podcastHosts.manage!.loadRows(ctx, { accessToken: "t" });
    await podcastHosts.manage!.loadRows(ctx, { accessToken: "t" });
    expect(hubPodcastAction).toHaveBeenCalledTimes(2);
  });

  it("a refused read surfaces its sentence as the section's error", async () => {
    (hubPodcastAction as jest.Mock).mockResolvedValueOnce({ success: false, data: null, error: "not_found", message: "That podcast no longer exists." });
    await expect(podcastSocials.manage!.loadRows(ctx, { accessToken: "t" })).rejects.toThrow("That podcast no longer exists.");
  });
});
