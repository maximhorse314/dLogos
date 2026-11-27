import { validateSeedingEnsure, resolvableScopes } from "../queue/jobs/seedingEnsure";
import { seedingEnsureDedupeKey } from "../http/routes/seeding";
import { SECTION_IDS_BY_SCOPE } from "../campaigns/seeding/runCampaignSeeding";

// Deliberately dependency-free (no jest.mock), so this suite runs under both jest and
// bun. The surrounding seeding suites use jest.mock and cannot run under bun at all,
// which is exactly why the request-validation logic was written as pure functions.

describe("resolvableScopes", () => {
  it("derives scopes from the ids present", () => {
    expect(resolvableScopes({ podcast_id: "p" })).toEqual(["podcast"]);
    expect(resolvableScopes({ profile_id: "u" })).toEqual(["speaker"]);
    // nomination needs BOTH, and is listed alongside the two single-id scopes.
    expect(resolvableScopes({ podcast_id: "p", profile_id: "u" })).toEqual(["podcast", "nomination", "speaker"]);
    expect(resolvableScopes({})).toEqual([]);
  });
});

describe("validateSeedingEnsure", () => {
  it("requires at least one id", () => {
    expect(validateSeedingEnsure({})).toEqual({ error: "podcast_id or profile_id is required" });
  });

  it("defaults to every scope the ids can serve", () => {
    expect(validateSeedingEnsure({ podcast_id: "p", profile_id: "u" })).toEqual({
      scopes: ["podcast", "nomination", "speaker"],
    });
    expect(validateSeedingEnsure({ podcast_id: "p" })).toEqual({ scopes: ["podcast"] });
  });

  it("honours an explicit scope subset", () => {
    expect(validateSeedingEnsure({ podcast_id: "p", profile_id: "u", scopes: ["speaker"] })).toEqual({
      scopes: ["speaker"],
    });
  });

  it("REJECTS a requested scope whose ids are missing, rather than silently dropping it", () => {
    // The important case: quietly seeding only the podcast when the caller asked for the
    // nomination too would report success for work that never happened.
    const out = validateSeedingEnsure({ podcast_id: "p", scopes: ["nomination"] });
    expect("error" in out).toBe(true);
    expect((out as { error: string }).error).toContain("nomination");
  });

  it("rejects an unknown scope name", () => {
    const out = validateSeedingEnsure({ podcast_id: "p", scopes: ["podcastt" as never] });
    expect((out as { error: string }).error).toContain("unknown scope");
  });

  it("accepts a section list that matches the requested scopes", () => {
    const [first] = SECTION_IDS_BY_SCOPE.podcast;
    expect(validateSeedingEnsure({ podcast_id: "p", sections: [first] })).toEqual({ scopes: ["podcast"] });
  });

  it("rejects a section list that matches nothing in scope", () => {
    // Otherwise the job runs, seeds nothing, and reports success.
    const out = validateSeedingEnsure({ podcast_id: "p", sections: ["speaker_bio"] });
    expect((out as { error: string }).error).toContain("none of the requested sections");
  });

  it("accepts a partially-matching section list", () => {
    // A caller sweeping one section id across mixed scopes shouldn't have to pre-filter.
    const out = validateSeedingEnsure({
      podcast_id: "p",
      profile_id: "u",
      sections: ["categories", "speaker_categories", "not_a_section"],
    });
    expect(out).toEqual({ scopes: ["podcast", "nomination", "speaker"] });
  });
});

describe("seedingEnsureDedupeKey", () => {
  it("is stable regardless of scope/section ORDER", () => {
    const a = seedingEnsureDedupeKey({ podcast_id: "p", scopes: ["speaker", "podcast"], sections: ["b", "a"] });
    const b = seedingEnsureDedupeKey({ podcast_id: "p", scopes: ["podcast", "speaker"], sections: ["a", "b"] });
    expect(a).toBe(b);
  });

  it("does NOT collapse a targeted backfill into a gap-fill of everything", () => {
    // These do different work: one seeds a named section regardless of existing data,
    // the other seeds whatever is missing. Sharing a key would drop one of them.
    const gapFill = seedingEnsureDedupeKey({ podcast_id: "p" });
    const backfill = seedingEnsureDedupeKey({ podcast_id: "p", sections: ["categories"] });
    expect(gapFill).not.toBe(backfill);
  });

  it("separates different targets", () => {
    expect(seedingEnsureDedupeKey({ podcast_id: "p1" })).not.toBe(seedingEnsureDedupeKey({ podcast_id: "p2" }));
    expect(seedingEnsureDedupeKey({ podcast_id: "p" })).not.toBe(
      seedingEnsureDedupeKey({ podcast_id: "p", profile_id: "u" }),
    );
  });
});

describe("SECTION_IDS_BY_SCOPE", () => {
  it("covers all three scopes and is non-empty", () => {
    // Guards the ensure route's section filter: an empty scope list would make every
    // sectioned request fail validation with a confusing "matches nothing".
    for (const scope of ["podcast", "nomination", "speaker"] as const) {
      expect(SECTION_IDS_BY_SCOPE[scope].length).toBeGreaterThan(0);
    }
    // The new taxonomy sections are reachable through this route, which is what makes
    // the tags backfill possible at all.
    expect(SECTION_IDS_BY_SCOPE.podcast).toContain("categories");
    expect(SECTION_IDS_BY_SCOPE.speaker).toContain("speaker_categories");
    expect(SECTION_IDS_BY_SCOPE.nomination).toContain("nomination_tags");
  });
});
