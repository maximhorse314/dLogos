jest.mock("@/services/search", () => ({ searchPodcasts: jest.fn(), indexPerson: jest.fn(async () => true) }));
jest.mock("@/services/catalysts", () => ({ findOrCreateCatalystProfile: jest.fn() }));
jest.mock("@/services/seeding", () => ({ platformProfileId: jest.fn() }));
jest.mock("@/services/votes", () => ({ castPublicVote: jest.fn() }));
jest.mock("@/services/xProfiles", () => ({ getProfile: jest.fn() }));
jest.mock("@/services/profilePhotoService", () => ({ storeXPhoto: jest.fn() }));
jest.mock("../queue/jobs/personSearchAndCreate", () => ({ runPersonSearchAndCreate: jest.fn() }));
jest.mock("../queue/jobs/sideEffect", () => ({ submitSideEffect: jest.fn(async () => ({ jobId: "e1", deduped: false })) }));

import { searchPodcasts } from "@/services/search";
import { findOrCreateCatalystProfile } from "@/services/catalysts";
import { platformProfileId } from "@/services/seeding";
import { castPublicVote } from "@/services/votes";
import { runPersonSearchAndCreate } from "../queue/jobs/personSearchAndCreate";
import { submitSideEffect } from "../queue/jobs/sideEffect";
import { resolveCampaignVote } from "../campaigns/vote";
import type { CampaignVars } from "../campaigns/types";

function vars(overrides: Partial<CampaignVars> = {}): CampaignVars {
  return { campaignName: "Guest x Podcast", guestName: "Guest Person", hostPodcastName: "The Show", ...overrides };
}
const shows = (...podcasts: { id: string; name: string; slug: string }[]) => ({ podcasts, total: podcasts.length, source: "elasticsearch" });
const guestAccount = (created = false) => ({
  person: { profileId: "guest1", name: "Guest Person", handle: "@guest", slug: "guest-person-abc123", imageUrl: null, bio: null },
  created,
});

describe("resolveCampaignVote", () => {
  afterEach(() => jest.restoreAllMocks());
  beforeEach(() => {
    jest.clearAllMocks();
    (platformProfileId as jest.Mock).mockResolvedValue("dlogos-profile-1");
  });

  it("throws when no podcast matches", async () => {
    (searchPodcasts as jest.Mock).mockResolvedValue(shows());
    (findOrCreateCatalystProfile as jest.Mock).mockResolvedValue(guestAccount());

    await expect(resolveCampaignVote(vars({ guestXHandle: "@guest" }))).rejects.toThrow('no dLogos podcast match for "The Show"');
    expect(castPublicVote).not.toHaveBeenCalled();
  });

  it("resolves the guest as the profile of their X account when Airtable has the handle, and votes as the platform", async () => {
    (searchPodcasts as jest.Mock).mockResolvedValue(shows({ id: "pod1", name: "The Show", slug: "the-show" }));
    (findOrCreateCatalystProfile as jest.Mock).mockResolvedValue(guestAccount());
    (castPublicVote as jest.Mock).mockResolvedValue({ id: "sig1", isNew: true });

    const result = await resolveCampaignVote(vars({ guestXHandle: "Guest" }));

    expect(runPersonSearchAndCreate).not.toHaveBeenCalled();
    expect((findOrCreateCatalystProfile as jest.Mock).mock.calls[0][1]).toEqual({ handle: "@guest" });
    expect((searchPodcasts as jest.Mock).mock.calls[0][1]).toEqual({ query: "The Show", limit: 1 });
    expect((castPublicVote as jest.Mock).mock.calls[0][1]).toEqual(
      expect.objectContaining({
        pair: { podcastId: "pod1", nomineeProfileId: "guest1" },
        signer: expect.objectContaining({ profileId: "dlogos-profile-1", email: "team@dlogos.xyz" }),
      }),
    );
    expect(result).toEqual({
      podcastId: "pod1", podcastSlug: "the-show", guestProfileId: "guest1", guestSlug: "guest-person-abc123", guestXHandle: "@guest", signatureId: "sig1", isNewSignature: true,
    });
  });

  it("overwrites vars.nominationPageUrl with the real podcast page URL once the podcast is resolved", async () => {
    (searchPodcasts as jest.Mock).mockResolvedValue(shows({ id: "pod1", name: "The Show", slug: "the-show-abc123" }));
    (findOrCreateCatalystProfile as jest.Mock).mockResolvedValue(guestAccount());
    (castPublicVote as jest.Mock).mockResolvedValue({ id: "sig1", isNew: true });

    const campaignVars = vars({ guestXHandle: "@guest", nominationPageUrl: "https://lite.dlogos.xyz/podcasts/the-show/guests/guest" });
    await resolveCampaignVote(campaignVars);

    expect(campaignVars.nominationPageUrl).toBe("https://dlogos.xyz/podcasts/the-show-abc123/guests/guest-person-abc123");
    expect(campaignVars.podcastPageUrl).toBe("https://dlogos.xyz/podcasts/the-show-abc123");
    expect(campaignVars.guestPageUrl).toBe("https://dlogos.xyz/guest-person-abc123");
    expect(campaignVars.podcastSlug).toBe("the-show-abc123");
    expect(campaignVars.guestSlug).toBe("guest-person-abc123");
  });

  it("falls back to the web-search-and-create job when no X handle is known", async () => {
    (searchPodcasts as jest.Mock).mockResolvedValue(shows({ id: "pod1", name: "The Show", slug: "the-show" }));
    (runPersonSearchAndCreate as jest.Mock).mockResolvedValue({
      created: true, profile: { id: "guest2", slug: "guest-person-def456", x_handle: null }, matched_person_name: "Guest Person",
    });
    (castPublicVote as jest.Mock).mockResolvedValue({ id: "sig2", isNew: true });

    const result = await resolveCampaignVote(vars());

    expect(findOrCreateCatalystProfile).not.toHaveBeenCalled();
    expect(runPersonSearchAndCreate).toHaveBeenCalledWith("Guest Person");
    expect(result.guestProfileId).toBe("guest2");
  });

  it("throws when the web search only turns up ambiguous name-matched candidates", async () => {
    (searchPodcasts as jest.Mock).mockResolvedValue(shows({ id: "pod1", name: "The Show", slug: "the-show" }));
    (runPersonSearchAndCreate as jest.Mock).mockResolvedValue({
      created: false, profile: null, existing_candidates: [{ id: "cand1" }], matched_person_name: "Guest Person",
    });

    await expect(resolveCampaignVote(vars())).rejects.toThrow("matched existing candidate(s) by name");
    expect(castPublicVote).not.toHaveBeenCalled();
  });

  it("propagates a vote failure (hard-fails activation)", async () => {
    (searchPodcasts as jest.Mock).mockResolvedValue(shows({ id: "pod1", name: "The Show", slug: "the-show" }));
    (findOrCreateCatalystProfile as jest.Mock).mockResolvedValue(guestAccount());
    (castPublicVote as jest.Mock).mockRejectedValue(new Error("db unavailable"));
    // callService reports an unexpected error (console.error): expected here, kept out of the output.
    jest.spyOn(console, "error").mockImplementation(() => undefined);

    // callService wraps an unexpected error as `internal` (it reports it), keeping the original as `cause`.
    await expect(resolveCampaignVote(vars({ guestXHandle: "@guest" }))).rejects.toMatchObject({ code: "internal", cause: expect.objectContaining({ message: "db unavailable" }) });
  });
});

describe("the campaign vote's side effect", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (platformProfileId as jest.Mock).mockResolvedValue("dlogos-profile-1");
    (searchPodcasts as jest.Mock).mockResolvedValue(shows({ id: "pod1", name: "The Show", slug: "the-show" }));
    (findOrCreateCatalystProfile as jest.Mock).mockResolvedValue(guestAccount());
  });

  it("a new vote submits vote.recorded in process; a repeat submits nothing", async () => {
    (castPublicVote as jest.Mock).mockResolvedValueOnce({ id: "sig1", isNew: true });
    await resolveCampaignVote(vars({ guestXHandle: "@guest" }));
    expect(submitSideEffect).toHaveBeenCalledWith({ key: "vote.recorded", payload: { signatureIds: ["sig1"], source: "campaign" } });
    (castPublicVote as jest.Mock).mockResolvedValueOnce({ id: "sig1", isNew: false });
    await resolveCampaignVote(vars({ guestXHandle: "@guest" }));
    expect(submitSideEffect).toHaveBeenCalledTimes(1);
  });

  it("a failed submit never fails the activation", async () => {
    (castPublicVote as jest.Mock).mockResolvedValueOnce({ id: "sig1", isNew: true });
    (submitSideEffect as jest.Mock).mockRejectedValueOnce(new Error("db down"));
    await expect(resolveCampaignVote(vars({ guestXHandle: "@guest" }))).resolves.toMatchObject({ signatureId: "sig1" });
  });
});
