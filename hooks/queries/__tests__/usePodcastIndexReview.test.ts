// The /admin "Podcast index" review hooks: each pane decision goes to its Server Action with the
// admin's token, and the optimistic helpers take a decided row out of the cache.
jest.mock("@/utils/auth", () => ({ getFEAccessToken: async () => "admin-token" }));
const ok = (data: unknown, message: string | null = null) => ({ success: true, data, message, error: null });
const actions = {
  linkSpeakerGroupAction: jest.fn(async (..._a: unknown[]) => ok({ linked: 2, name: "Jamie Vernon" }, "Linked 2 rows to Jamie Vernon.")),
  sendSpeakerToIdentifyAction: jest.fn(async (..._a: unknown[]) => ok({ updated: 1 }, "Queued for identification.")),
  markSpeakerGroupAction: jest.fn(async (..._a: unknown[]) => ok({ updated: 1 }, "Removed from the queue.")),
  createSpeakerFromIdentityAction: jest.fn(async (..._a: unknown[]) => ({ success: false, data: null, message: "This row has no confirmed web person to create a profile from.", error: "speaker_no_identity" })),
};
jest.mock("@/app/_shared/admin/podcastIndexActions", () => ({
  linkSpeakerGroupAction: (...a: unknown[]) => actions.linkSpeakerGroupAction(...a),
  sendSpeakerToIdentifyAction: (...a: unknown[]) => actions.sendSpeakerToIdentifyAction(...a),
  markSpeakerGroupAction: (...a: unknown[]) => actions.markSpeakerGroupAction(...a),
  createSpeakerFromIdentityAction: (...a: unknown[]) => actions.createSpeakerFromIdentityAction(...a),
  acceptHostSuggestionAction: jest.fn(),
  podcastIndexHostSuggestionsAction: jest.fn(),
  podcastIndexIdentityReviewAction: jest.fn(),
  podcastIndexSpeakerReviewAction: jest.fn(),
}));

import { identityDecision, speakerDecision, withoutHost, withoutIdentity, withoutSpeakerRow } from "@/hooks/queries/usePodcastIndexReview";

beforeEach(() => jest.clearAllMocks());

describe("pane decisions", () => {
  it("a Speakers-pane link, identify and settle each reach their action with the admin's token", async () => {
    expect(await speakerDecision("r1", { action: "link", profile: "jamie-vernon" })).toEqual({ data: { linked: 2, name: "Jamie Vernon" }, message: "Linked 2 rows to Jamie Vernon." });
    expect(actions.linkSpeakerGroupAction).toHaveBeenCalledWith("admin-token", { rowId: "r1", profile: "jamie-vernon", surface: "speakers" });
    await speakerDecision("r1", { action: "identify" });
    expect(actions.sendSpeakerToIdentifyAction).toHaveBeenCalledWith("admin-token", { rowId: "r1" });
    await speakerDecision("r1", { action: "not_a_person" });
    await speakerDecision("r1", { action: "ignore" });
    expect(actions.markSpeakerGroupAction.mock.calls.map((c) => c[1])).toEqual([{ rowId: "r1", mark: "not_a_person" }, { rowId: "r1", mark: "ignore" }]);
  });

  it("an Identities-pane link names the profile by id; a refused create rejects with the action's sentence", async () => {
    await identityDecision("r2", { action: "link", profile_id: "p-1" });
    expect(actions.linkSpeakerGroupAction).toHaveBeenCalledWith("admin-token", { rowId: "r2", profile: "p-1", surface: "identities" });
    await expect(identityDecision("r2", { action: "create" })).rejects.toThrow("This row has no confirmed web person to create a profile from.");
  });
});

describe("optimistic review helpers", () => {
  it("removes an ambiguous row or an unmatched group by its row id", () => {
    const review = {
      ambiguous: [{ id: "a" }, { id: "b" }],
      unmatched: [{ row_id: "g1" }, { row_id: "g2" }],
    } as never;
    expect(withoutSpeakerRow(review, "a")).toEqual({ ambiguous: [{ id: "b" }], unmatched: [{ row_id: "g1" }, { row_id: "g2" }] });
    expect(withoutSpeakerRow(review, "g2")).toEqual({ ambiguous: [{ id: "a" }, { id: "b" }], unmatched: [{ row_id: "g1" }] });
  });
  it("removes an identity group and a host suggestion", () => {
    expect(withoutIdentity([{ row_id: "x" }, { row_id: "y" }] as never, "x")).toEqual([{ row_id: "y" }]);
    expect(withoutHost([{ podcast_id: "p", profile_id: "1" }, { podcast_id: "p", profile_id: "2" }] as never, "p", "1")).toEqual([{ podcast_id: "p", profile_id: "2" }]);
  });
});
