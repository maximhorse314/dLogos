import { missingTaxonomySection, taxonomySeedRequest } from "@/services/seeding";

describe("taxonomySeedRequest", () => {
  it("seeds a podcast missing either half of its taxonomy", () => {
    expect(taxonomySeedRequest({ scope: "podcast", podcastId: "p1", categories: ["ai"], tags: [] })).toEqual({
      scopes: ["podcast"],
      podcast_id: "p1",
      sections: ["categories"],
    });
    expect(missingTaxonomySection({ scope: "podcast", podcastId: "p1", categories: null, tags: ["AI"] })).toBe("categories");
  });

  it("asks nothing of a podcast that has both", () => {
    expect(taxonomySeedRequest({ scope: "podcast", podcastId: "p1", categories: ["ai"], tags: ["AI"] })).toBeNull();
  });

  it("seeds a nomination's tags only, keyed by the guest's profile", () => {
    expect(
      taxonomySeedRequest({ scope: "nomination", podcastId: "p1", profileId: "g1", xHandle: "@sama", tags: undefined }),
    ).toEqual({ scopes: ["nomination"], podcast_id: "p1", profile_id: "g1", x_handle: "@sama", sections: ["nomination_tags"] });
    expect(taxonomySeedRequest({ scope: "nomination", podcastId: "p1", profileId: "g1", tags: ["AI"] })).toBeNull();
  });

  it("leaves x_handle off for an X-less nominee", () => {
    const req = taxonomySeedRequest({ scope: "nomination", podcastId: "p1", profileId: "g1", xHandle: null, tags: [] });
    expect(req?.x_handle).toBeUndefined();
  });

  it("seeds a speaker's categories when either half is missing", () => {
    expect(taxonomySeedRequest({ scope: "speaker", profileId: "s1", categories: [], tags: [] })).toEqual({
      scopes: ["speaker"],
      profile_id: "s1",
      sections: ["speaker_categories"],
    });
    expect(taxonomySeedRequest({ scope: "speaker", profileId: "s1", categories: ["ai"], tags: ["AI"] })).toBeNull();
  });
});
