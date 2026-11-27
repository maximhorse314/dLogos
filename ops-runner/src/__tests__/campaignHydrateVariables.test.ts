jest.mock("@/services/seeding", () => ({
  getSeedPodcast: jest.fn(),
  getSeedProfile: jest.fn(),
  listSeedEpisodes: jest.fn(async () => []),
  listCandidatePodcasts: jest.fn(),
  formatCandidatePodcasts: jest.fn(() => "- slug: other-show | Other Show"),
}));
jest.mock("@/services/profiles", () => ({ resolvePerson: jest.fn() }));

import { getSeedPodcast, getSeedProfile, listCandidatePodcasts } from "@/services/seeding";
import { hydrateVariables, normalizeHandle } from "../campaigns/seeding/hydrateVariables";

/** The rows the seeding service answers (each read takes `(db, input)`). */
function mockRows(podcast: unknown, profile: unknown) {
  (getSeedPodcast as jest.Mock).mockResolvedValue(podcast);
  (getSeedProfile as jest.Mock).mockResolvedValue(profile);
}

describe("normalizeHandle", () => {
  it("lowercases and adds a leading @ if missing", () => {
    expect(normalizeHandle("GuestName")).toBe("@guestname");
    expect(normalizeHandle("@GuestName")).toBe("@guestname");
  });
});

describe("hydrateVariables", () => {
  beforeEach(() => jest.clearAllMocks());

  it("only fetches the sources a prompt's declared vars actually need (podcast-only)", async () => {
    mockRows({ name: "The Show", description: "desc", categories: ["ai"], host: "Host" }, null);
    const vars = await hydrateVariables("podcast.description", { x_handle: "", podcast_id: "pod1" });
    expect((getSeedPodcast as jest.Mock).mock.calls[0][1]).toEqual({ podcastId: "pod1" });
    expect(getSeedProfile).not.toHaveBeenCalled();
    expect(vars).toEqual({ podcast_name: "The Show", podcast_description: "desc" });
  });

  it("throws when a podcast var is declared but no podcast_id is given", async () => {
    mockRows(null, null);
    await expect(hydrateVariables("podcast.description", { x_handle: "" })).rejects.toThrow("no podcast_id");
  });

  it("throws when the podcast isn't found", async () => {
    mockRows(null, null);
    await expect(hydrateVariables("podcast.description", { x_handle: "", podcast_id: "pod1" })).rejects.toThrow("podcast not found");
  });

  it("resolves speaker vars from profile_id, falling back to the handle when the name is blank", async () => {
    mockRows(null, { first_name: null, last_name: null, custom_title: null, bio: "A bio", social_links: [] });
    const vars = await hydrateVariables("speaker.bio", { x_handle: "@guestname", profile_id: "profile1" });
    expect(vars.speaker_name).toBe("guestname");
    expect(vars.speaker_bio).toBe("A bio");
  });

  it("fetches candidate podcasts only when declared, using the podcast's categories", async () => {
    mockRows({ name: "The Show", description: "desc", categories: ["ai", "tech"], host: "Host" }, null);
    (listCandidatePodcasts as jest.Mock).mockResolvedValue([{ slug: "other-show", name: "Other Show", description: null, categories: ["ai"] }]);
    const vars = await hydrateVariables("podcast.similar_podcasts", { x_handle: "", podcast_id: "pod1" });
    expect((listCandidatePodcasts as jest.Mock).mock.calls[0][1]).toEqual({ podcastId: "pod1", categories: ["ai", "tech"] });
    expect(vars.candidate_podcasts).toContain("Other Show");
  });

  it("throws when the profile isn't found by profile_id", async () => {
    mockRows(null, null);
    await expect(hydrateVariables("speaker.bio", { x_handle: "@x", profile_id: "missing" })).rejects.toThrow("profile not found for id=missing");
  });

  // guest_identity replaced the bare x_handle on the guest-identifying prompts.
  // An X-less guest must still hydrate — and must say the handle is absent
  // EXPLICITLY, so the model doesn't invent one or silently return nothing (which
  // is what happened when the template rendered a bare "@").
  it("hydrates guest_identity for an X-less guest and states the missing handle", async () => {
    mockRows(null, { first_name: "Jo", last_name: "Cherry", custom_title: null, bio: "A bio", social_links: [] });
    const vars = await hydrateVariables("speaker.embedded_media", { x_handle: "", profile_id: "profile1" });
    expect(vars.speaker_name).toBe("Jo Cherry");
    expect(vars.guest_identity).toContain("Name: Jo Cherry");
    expect(vars.guest_identity).toContain("NONE");
    expect(vars.guest_identity).not.toContain("X handle: @");
  });

  it("includes website and Wikidata in guest_identity when known", async () => {
    mockRows(null, {
      first_name: "Jo",
      last_name: "Cherry",
      custom_title: null,
      bio: "A bio",
      social_links: [],
      website: "https://example.org",
      wikidata_metadata: { description: "Economist and analyst" },
    });
    const vars = await hydrateVariables("speaker.embedded_media", { x_handle: "@jo", profile_id: "profile1" });
    expect(vars.guest_identity).toContain("X handle: @jo");
    expect(vars.guest_identity).toContain("Website: https://example.org");
    expect(vars.guest_identity).toContain("Economist and analyst");
  });

  // The "at least one identity signal" rule: with nothing substantive known,
  // hydration must fail loudly rather than send an unanswerable prompt.
  it("throws when nothing substantive is known about the guest", async () => {
    mockRows(null, { first_name: null, last_name: null, custom_title: null, bio: null, social_links: [] });
    await expect(
      hydrateVariables("speaker.embedded_media", { x_handle: "", profile_id: "profile1" }),
    ).rejects.toThrow(/guest_identity/);
  });

  describe("catalyst_kind_instruction (nomination.catalysts)", () => {
    beforeEach(() => {
      mockRows(
        { name: "The Show", description: "desc", categories: ["ai"], host: "Host" },
        { first_name: "Jo", last_name: "Cherry", custom_title: null, bio: "A bio", social_links: [] },
      );
    });

    it("defaults to people-only when catalyst_kinds is omitted", async () => {
      const vars = await hydrateVariables("nomination.catalysts", { x_handle: "@jo", podcast_id: "pod1", profile_id: "profile1" });
      expect(vars.catalyst_kind_instruction).toMatch(/ONLY on individual people/);
      expect(vars.catalyst_kind_instruction).toContain('"type": "person"');
    });

    it("instructs orgs-only when catalyst_kinds is ['org']", async () => {
      const vars = await hydrateVariables("nomination.catalysts", {
        x_handle: "@jo", podcast_id: "pod1", profile_id: "profile1", catalyst_kinds: ["org"],
      });
      expect(vars.catalyst_kind_instruction).toMatch(/ONLY on organizations/);
      expect(vars.catalyst_kind_instruction).toContain('"type": "org"');
    });

    it("instructs a mix of both when catalyst_kinds includes person and org", async () => {
      const vars = await hydrateVariables("nomination.catalysts", {
        x_handle: "@jo", podcast_id: "pod1", profile_id: "profile1", catalyst_kinds: ["person", "org"],
      });
      expect(vars.catalyst_kind_instruction).toMatch(/mix of individual people AND organizations/);
    });
  });
});
