jest.mock("@/services/opsRunner/client", () => ({
  submitWrite: jest.fn(async () => ({ jobId: "job-1", deduped: false })),
}));
/** The one read the save path makes itself (`authorFor`): the author's profile id. */
const fakeDb = { select: () => ({ from: () => ({ where: () => ({ limit: async () => [{ id: "author-1" }] }) }) }) } as never;

import { submitWrite } from "@/services/opsRunner/client";
import {
  runContentSaveJob,
  runPageConfigSaveJob,
  runPageConfigBundleSaveJob,
  parseSaveContext,
  parseBundleSections,
  sectionContextRequirements,
} from "../saves";
import { PAGE_CONFIG_BUNDLE_SECTION_ID } from "@/constants/seedSectionRegistry";

const PODCAST_REQ = { podcastId: true, profileId: false, nominee: false };
const SPEAKER_REQ = { podcastId: false, profileId: true, nominee: false };
const NOMINATION_REQ = { podcastId: true, profileId: false, nominee: true };

describe("parseSaveContext", () => {
  it("requires podcast_id by default and normalizes a supplied handle", () => {
    expect(parseSaveContext({ podcast_id: "p1", x_handle: "@Jane" })).toEqual({ podcast_id: "p1", x_handle: "@jane" });
    expect(parseSaveContext({ podcast_id: "", x_handle: "@jane" })).toBeNull();
  });

  it("podcast scope: a blank/absent handle is fine, podcast_id is not", () => {
    expect(parseSaveContext({ podcast_id: "p1" }, PODCAST_REQ)).toEqual({ podcast_id: "p1", x_handle: "" });
    expect(parseSaveContext({ podcast_id: "p1", x_handle: "" }, PODCAST_REQ)).toEqual({ podcast_id: "p1", x_handle: "" });
    expect(parseSaveContext({ x_handle: "" }, PODCAST_REQ)).toBeNull();
  });

  it("speaker scope: requires profile_id, not podcast_id", () => {
    expect(parseSaveContext({ profile_id: "pr1" }, SPEAKER_REQ)).toEqual({ profile_id: "pr1", x_handle: "" });
    expect(parseSaveContext({ podcast_id: "p1" }, SPEAKER_REQ)).toBeNull();
  });

  // The X-less fix: a nominee identity is satisfied by EITHER id, so a nominee
  // with no X handle at all is accepted as long as we know their profile.
  it("nomination scope: accepts profile_id with NO handle (X-less nominee)", () => {
    expect(parseSaveContext({ podcast_id: "p1", profile_id: "pr1", x_handle: "" }, NOMINATION_REQ)).toEqual({
      podcast_id: "p1",
      profile_id: "pr1",
      x_handle: "",
    });
    expect(parseSaveContext({ podcast_id: "p1", profile_id: "pr1" }, NOMINATION_REQ)).toEqual({
      podcast_id: "p1",
      profile_id: "pr1",
      x_handle: "",
    });
  });

  it("nomination scope: accepts a handle with no profile_id (legacy nominee)", () => {
    expect(parseSaveContext({ podcast_id: "p1", x_handle: "@Jane" }, NOMINATION_REQ)).toEqual({
      podcast_id: "p1",
      x_handle: "@jane",
    });
  });

  it("nomination scope: rejects a context with neither identity", () => {
    expect(parseSaveContext({ podcast_id: "p1" }, NOMINATION_REQ)).toBeNull();
    expect(parseSaveContext({ podcast_id: "p1", x_handle: "   " }, NOMINATION_REQ)).toBeNull();
  });
});

describe("sectionContextRequirements", () => {
  it("podcast-scoped sections need only podcast_id", () => {
    for (const id of ["description", "categories", "host_and_socials"]) {
      expect(sectionContextRequirements(id)).toEqual(PODCAST_REQ);
    }
  });

  it("speaker-scoped sections need profile_id instead of podcast_id", () => {
    for (const id of ["speaker_bio", "speaker_socials", "speaker_page_layout"]) {
      expect(sectionContextRequirements(id)).toEqual(SPEAKER_REQ);
    }
  });

  it("nomination-scoped sections need podcast_id + a nominee identity", () => {
    expect(sectionContextRequirements("why_this_matters")).toEqual(NOMINATION_REQ);
  });

  it("unknown ids (e.g. the nomination 'page_config' save) are nomination-shaped", () => {
    expect(sectionContextRequirements("page_config")).toEqual(NOMINATION_REQ);
    expect(sectionContextRequirements("")).toEqual(NOMINATION_REQ);
  });

  // Regression: a speaker page_config bundle save (e.g. the "Page Layout" card)
  // was 400ing unconditionally — the bundle id alone can't reveal which surface
  // bundled it, and the old hardcoded "bundle = podcast" assumption made
  // parseSaveContext require podcast_id, which a speaker context never has.
  it("resolves a page_config bundle from its bundled section ids", () => {
    expect(sectionContextRequirements(PAGE_CONFIG_BUNDLE_SECTION_ID)).toEqual(PODCAST_REQ);
    expect(sectionContextRequirements(PAGE_CONFIG_BUNDLE_SECTION_ID, ["page_layout"])).toEqual(PODCAST_REQ);
    expect(sectionContextRequirements(PAGE_CONFIG_BUNDLE_SECTION_ID, ["speaker_page_layout"])).toEqual(SPEAKER_REQ);
  });
});

describe("parseBundleSections", () => {
  it("parses a well-formed sections array", () => {
    expect(
      parseBundleSections([
        { section_id: "similar_podcasts", queue: { inserts: [], updates: [{ a: 1 }], deletes: [] }, postAsDlogos: false },
      ]),
    ).toEqual([
      { sectionId: "similar_podcasts", queue: { inserts: [], updates: [{ a: 1 }], deletes: [] }, postAsDlogos: false },
    ]);
  });
  it("rejects empty / malformed input", () => {
    expect(parseBundleSections([])).toBeNull();
    expect(parseBundleSections("nope")).toBeNull();
    expect(parseBundleSections([{ queue: {} }])).toBeNull(); // missing section_id
    expect(parseBundleSections([{ section_id: "x", queue: 5 }])).toBeNull(); // bad queue
  });
});

describe("runContentSaveJob", () => {
  beforeEach(() => {
    (submitWrite as jest.Mock).mockClear();
  });

  it("submits the section's write ops for a catalysts-section save", async () => {
    const queue = { inserts: [{ name: "Ada", comment: "aligned" }], updates: [], deletes: [] };
    const context = { podcast_id: "11111111-1111-1111-1111-111111111111", profile_id: "22222222-2222-2222-2222-222222222222", x_handle: "" };
    await runContentSaveJob(fakeDb, {
      sectionId: "catalysts",
      queue,
      context,
      postAsDlogos: false,
      supabaseUserId: "u1",
    });
    expect(submitWrite).toHaveBeenCalledTimes(1);
  });

  it("is a no-op (no submitWrite call) when the save has nothing to write", async () => {
    const queue = { inserts: [], updates: [], deletes: [] };
    const context = { podcast_id: "11111111-1111-1111-1111-111111111111", profile_id: "22222222-2222-2222-2222-222222222222", x_handle: "" };
    const out = await runContentSaveJob(fakeDb, {
      sectionId: "catalysts",
      queue,
      context,
      postAsDlogos: false,
      supabaseUserId: "u1",
    });
    expect(out).toEqual({ jobId: null, noop: true });
    expect(submitWrite).not.toHaveBeenCalled();
  });
});

describe("runPageConfigBundleSaveJob", () => {
  beforeEach(() => (submitWrite as jest.Mock).mockClear());
  const context = { podcast_id: "11111111-1111-1111-1111-111111111111", x_handle: "" };

  it("concatenates every section's ops into ONE submitWrite (one job)", async () => {
    const out = await runPageConfigBundleSaveJob(fakeDb, {
      supabaseUserId: "u1",
      context,
      sections: [
        { sectionId: "similar_podcasts", queue: { inserts: [], updates: [{ similar_pods: [{ slug: "a" }] }], deletes: [] }, postAsDlogos: false },
        { sectionId: "page_layout", queue: { inserts: [], updates: [{ hidden: true }], deletes: [] }, postAsDlogos: false },
      ],
    });
    expect(out.jobId).toBe("job-1");
    expect(submitWrite).toHaveBeenCalledTimes(1);
    const ops = (submitWrite as jest.Mock).mock.calls[0][0];
    // similar_pods merge + layout merge.
    expect(ops.length).toBeGreaterThanOrEqual(2);
    expect(ops.every((o: { table: string }) => o.table === "podcasts")).toBe(true);
    expect(ops.some((o: { action: string }) => o.action === "merge")).toBe(true);
  });

  it("noops (no submit) when every section's ops are empty", async () => {
    const out = await runPageConfigBundleSaveJob(fakeDb, {
      supabaseUserId: "u1",
      context,
      sections: [
        { sectionId: "similar_podcasts", queue: { inserts: [], updates: [], deletes: [] }, postAsDlogos: false },
      ],
    });
    expect(out).toEqual({ jobId: null, noop: true });
    expect(submitWrite).not.toHaveBeenCalled();
  });

  it("rejects a non-page_config section in the bundle", async () => {
    await expect(
      runPageConfigBundleSaveJob(fakeDb, {
        supabaseUserId: "u1",
        context,
        sections: [{ sectionId: "description", queue: { inserts: [], updates: [{ description: "x" }], deletes: [] }, postAsDlogos: false }],
      }),
    ).rejects.toMatchObject({ code: "invalid_input", details: { reason: "not_page_config" } });
  });
});

describe("runPageConfigSaveJob", () => {
  it("builds one upsert op carrying page_config and submits it", async () => {
    const out = await runPageConfigSaveJob({
      context: { podcast_id: "11111111-1111-1111-1111-111111111111", x_handle: "@jane" },
      pageConfig: { hidden: true, sections: [] },
    });
    expect(out.jobId).toBe("job-1");
    expect(submitWrite).toHaveBeenCalledWith([
      {
        table: "podcast_nomination_metadata",
        action: "upsert",
        rows: [
          {
            podcast_id: "11111111-1111-1111-1111-111111111111",
            x_handle: "@jane",
            page_config: { hidden: true, sections: [] },
          },
        ],
        onConflict: "podcast_id,x_handle",
      },
    ]);
  });

  // The X-less fix: with a profile id in context we key the row AND the conflict
  // target on nominee_profile_id. The handle-keyed target could never match an
  // X-less nominee's row (their x_handle is NULL and Postgres NULLs are
  // distinct), so the upsert would have inserted a duplicate instead of updating.
  it("keys the row and the conflict target on nominee_profile_id when profile_id is present", async () => {
    await runPageConfigSaveJob({
      context: {
        podcast_id: "11111111-1111-1111-1111-111111111111",
        profile_id: "22222222-2222-2222-2222-222222222222",
        x_handle: "",
      },
      pageConfig: { hidden: true, sections: [] },
    });
    expect(submitWrite).toHaveBeenCalledWith([
      {
        table: "podcast_nomination_metadata",
        action: "upsert",
        rows: [
          {
            podcast_id: "11111111-1111-1111-1111-111111111111",
            nominee_profile_id: "22222222-2222-2222-2222-222222222222",
            page_config: { hidden: true, sections: [] },
          },
        ],
        onConflict: "podcast_id,nominee_profile_id",
      },
    ]);
  });

  it("rejects an invalid page_config", async () => {
    await expect(
      runPageConfigSaveJob({
        context: { podcast_id: "bad", x_handle: "@jane" },
        pageConfig: { sections: [{ id: "not_real", visible: true, order: 1 }] },
      }),
    ).rejects.toMatchObject({ code: "invalid_input" });
  });
});
