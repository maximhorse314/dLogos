// Manage's nomination reads name the nominee by profile slug / id, so an X-less
// nominee (empty handle) loads its OWN rows — and a context with nothing to name the
// nominee by throws instead of sending an empty filter (which those endpoints treat
// as no filter, returning other nominees' rows).
import type { ModalContext } from "@/components/admin/manage/types";

const adminFetch = jest.fn();
jest.mock("@/utils/admin/adminFetch", () => ({ adminFetch: (...a: unknown[]) => adminFetch(...a) }));
const hubTopicsAction = jest.fn(async (..._a: unknown[]) => ({ success: true, data: [], error: null }));
const hubNominationMetadataAction = jest.fn(async (..._a: unknown[]) => ({ success: true, data: { tags: [], why_this_matters: null, sources: [] }, error: null }));
const hubNominationUpdatesAction = jest.fn(async (..._a: unknown[]) => ({ success: true, data: { updates: [], total: 0 }, error: null }));
jest.mock("@/app/_shared/admin/hubActions", () => ({
  hubTopicsAction: (...a: unknown[]) => hubTopicsAction(...a),
  hubNominationMetadataAction: (...a: unknown[]) => hubNominationMetadataAction(...a),
  hubNominationUpdatesAction: (...a: unknown[]) => hubNominationUpdatesAction(...a),
}));
const hubKeyCatalysts = jest.fn(async (..._a: unknown[]) => ({ success: true, data: { catalysts: [] }, message: undefined, error: null }));
jest.mock("@/app/_shared/admin/catalystActions", () => ({ hubKeyCatalystsAction: (...a: unknown[]) => hubKeyCatalysts(...a) }));
const hubEmbeddedMedia = jest.fn(async (..._a: unknown[]) => ({ success: true, data: [], message: undefined, error: null }));
jest.mock("@/app/_shared/admin/mediaActions", () => ({ hubEmbeddedMediaAction: (...a: unknown[]) => hubEmbeddedMedia(...a) }));

import { nomineeFilter, nomineeRef } from "../_shared";
import { catalysts } from "../catalysts";
import { embeddedMedia } from "../embeddedMedia";
import { tagsSection } from "../tagsSection";
import { topicsQuestions } from "../topicsQuestions";
import { updates } from "../updates";
import { whyThisMatters } from "../whyThisMatters";

const X_LESS: ModalContext = { podcast_id: "p1", profile_id: "sp-2", profile_slug: "jamie-lee", x_handle: "" };
const HANDLE_ONLY: ModalContext = { podcast_id: "p1", x_handle: "@saylor" };
const NOTHING: ModalContext = { podcast_id: "p1", x_handle: "" };
const opts = { accessToken: "t" };

beforeEach(() => adminFetch.mockReset().mockResolvedValue({}));

describe("nomineeRef / nomineeFilter", () => {
  it("names the nominee's own rows by profile id", () => {
    expect(nomineeRef(X_LESS)).toEqual({ kind: "nomination", podcastId: "p1", profileId: "sp-2" });
    expect(() => nomineeRef(HANDLE_ONLY)).toThrow();
  });

  it("filters by profile id, falling back to the handle", () => {
    expect(nomineeFilter(X_LESS, "speaker_profile_id", "speaker_x_handle")).toEqual({ speaker_profile_id: "sp-2" });
    expect(nomineeFilter(HANDLE_ONLY, "nominee_profile_id", "x_handle")).toEqual({ x_handle: "@saylor" });
  });

  it("throws rather than read with no nominee filter", () => {
    expect(() => nomineeFilter(NOTHING, "speaker_profile_id", "speaker_x_handle")).toThrow();
  });
});

describe("an X-less nominee's Manage reads", () => {
  it("catalysts read by the nominee's profile id (the hub action)", async () => {
    await catalysts.manage!.loadRows!(X_LESS, opts);
    expect(hubKeyCatalysts).toHaveBeenCalledWith("t", { podcastId: "p1", profileId: "sp-2" });
  });

  it.each([
    ["updates", updates, hubNominationUpdatesAction],
    ["why this matters", whyThisMatters, hubNominationMetadataAction],
    ["tags", tagsSection, hubNominationMetadataAction],
  ])("%s load through the hub action by profile id", async (_name, section, action) => {
    await section.manage!.loadRows!(X_LESS, opts);
    expect(action).toHaveBeenCalledWith("t", { kind: "nomination", podcastId: "p1", profileId: "sp-2" });
  });

  it("topics filter by speakerProfileId, never an empty handle (the hub's topics action)", async () => {
    await topicsQuestions.manage!.loadRows!(X_LESS, opts);
    const [token, filter] = hubTopicsAction.mock.calls[0];
    expect(token).toBe("t");
    expect(filter).toEqual({ podcastId: "p1", speakerProfileId: "sp-2" });
  });

  it("embedded media reads by the nominee's profile id (the hub action), never a handle", async () => {
    await embeddedMedia.manage!.loadRows!(X_LESS, opts);
    expect(hubEmbeddedMedia).toHaveBeenCalledWith("t", { surface: "nomination", podcastId: "p1", nomineeProfileId: "sp-2", assetTypes: ["media", "link"], allStatuses: true });
    await expect(embeddedMedia.manage!.loadRows!(HANDLE_ONLY, opts)).rejects.toThrow();
  });
});
