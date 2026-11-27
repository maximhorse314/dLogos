import { researchSeedContext, runCatalystResearch, type ResearchDeps, type ResearchReport } from "../services/catalysts/research";
import { CATALYST_MIN_TAGGABLE } from "@/constants/catalystResearch";
import type { CatalystDraft, ResearchCatalystRow as ExistingCatalyst } from "@/services/catalysts";
import type { PersonRow as NomineeProfile } from "@/services/profiles";

function profile(id: string, x_handle: string | null = `@${id}`): NomineeProfile {
  return { id, slug: id, first_name: id, last_name: "Person", x_handle, bio: null, image_url: null, profile_type: "reserved", node_type: "kol", x_follower_count: 50_000 };
}
function row(o: Partial<ExistingCatalyst> & { id: string; name: string }): ExistingCatalyst {
  return { descriptor: null, social_url: null, social_links: [], display_order: 0, image_url: null, catalyst_profile_id: null, linked_x_handle: null, ...o };
}
function fakeDeps(o: Partial<ResearchDeps> & { rows?: ExistingCatalyst[] } = {}) {
  const finalized: ResearchReport[] = [];
  const inserted: { pair: string; drafts: CatalystDraft[] }[] = [];
  const linked: string[] = [];
  const deps: ResearchDeps = {
    guardrails: async () => ({ adminManagementDisabled: false, opsRunnerSeedingDebug: false }),
    loadCatalysts: async () => o.rows ?? [],
    linkCatalyst: async (r) => { linked.push(r.id); return true; },
    generate: async () => ({ data: { catalysts: [] }, searches: 2 }),
    addCatalysts: async (podcastId, nomineeProfileId, drafts) => { inserted.push({ pair: `${podcastId}:${nomineeProfileId}`, drafts }); return drafts.length; },
    finalize: async (_p, _n, report) => { finalized.push(report); },
    platformProfileId: async () => "platform",
    resolver: {
      findProfileByHandle: async (h) => profile(h.replace("@", "")),
      findProfilesByName: async () => [],
      lookupX: async () => null,
      createProfileFromX: async (h) => profile(h.replace("@", "")),
    },
    ...o,
  };
  return { deps, finalized, inserted, linked };
}
const cand = (name: string, x_handle: string) => ({ name, comment: "c", descriptor: "", social_url: "", image_url: "", type: "person" as const, x_handle, catalyst_profile_id: null });

describe("runCatalystResearch", () => {
  it("does nothing and spends nothing when seeding debug is on", async () => {
    const generate = jest.fn();
    const { deps, finalized } = fakeDeps({ guardrails: async () => ({ adminManagementDisabled: false, opsRunnerSeedingDebug: true }), generate });
    const out = await runCatalystResearch("pod", "nom", deps);
    expect(out.status).toBe("skipped");
    expect(generate).not.toHaveBeenCalled();
    expect(finalized).toHaveLength(1);
  });

  it("links existing catalysts first and stops when that reaches the target", async () => {
    const generate = jest.fn();
    const handles = Array.from({ length: CATALYST_MIN_TAGGABLE }, (_, i) => `h${i}`);
    const rows = handles.map((h, i) => row({ id: `r-${h}`, name: `${h} Person`, social_url: `https://x.com/${h}`, display_order: i }));
    const { deps, linked } = fakeDeps({ rows, generate });
    const out = await runCatalystResearch("pod", "nom", deps);
    expect(linked).toEqual(handles.map((h) => `r-${h}`));
    expect(generate).not.toHaveBeenCalled();
    expect(out).toMatchObject({ status: "done", found: CATALYST_MIN_TAGGABLE });
  });

  it("links every row our database already knows, past the target, with no X lookup", async () => {
    const lookupX = jest.fn(async () => null);
    const count = CATALYST_MIN_TAGGABLE + 2;
    const rows = Array.from({ length: count }, (_, i) => row({ id: `r${i}`, name: `h${i} Person`, social_url: `https://x.com/h${i}`, display_order: i }));
    const { deps, linked } = fakeDeps({ rows, resolver: { ...fakeDeps().deps.resolver, lookupX } });
    const out = await runCatalystResearch("pod", "nom", deps);
    expect(linked).toHaveLength(count);
    expect(lookupX).not.toHaveBeenCalled();
    expect(out).toMatchObject({ status: "done", found: count });
  });

  it("tries free database matches before any paid lookup, then pays in display order", async () => {
    const lookupX = jest.fn(async (h: string) => ({ handle: `@${h}`, id: "1", name: `${h} Person`, bio: null, avatarUrl: null, followers: 50_000 }) as never);
    const rows = [
      row({ id: "late", name: "late Person", social_url: "https://x.com/late", display_order: 2 }),
      row({ id: "known", name: "known Person", social_url: "https://x.com/known", display_order: 5 }),
      row({ id: "early", name: "early Person", social_url: "https://x.com/early", display_order: 0 }),
    ];
    const { deps, linked } = fakeDeps({
      rows,
      resolver: {
        findProfileByHandle: async (h) => (h === "@known" ? profile("known") : null),
        findProfilesByName: async () => [],
        lookupX,
        createProfileFromX: async (h) => profile(h.replace("@", "")),
      },
    });
    await runCatalystResearch("pod", "nom", deps);
    expect(linked).toEqual(["known", "early", "late"]);
    expect(lookupX.mock.calls.map(([h]) => h)).toEqual(["early", "late"]);
  });

  it("makes no paid lookup once the database matches reach the target", async () => {
    const lookupX = jest.fn(async () => null);
    const known = Array.from({ length: CATALYST_MIN_TAGGABLE }, (_, i) => row({ id: `k${i}`, name: `k${i} Person`, social_url: `https://x.com/k${i}`, display_order: i + 1 }));
    const rows = [row({ id: "stranger", name: "Stranger Person", social_url: "https://x.com/stranger", display_order: 0 }), ...known];
    const { deps, linked } = fakeDeps({
      rows,
      resolver: {
        findProfileByHandle: async (h) => (h === "@stranger" ? null : profile(h.replace("@", ""))),
        findProfilesByName: async () => [],
        lookupX,
        createProfileFromX: async (h) => profile(h.replace("@", "")),
      },
    });
    await runCatalystResearch("pod", "nom", deps);
    expect(linked).toHaveLength(CATALYST_MIN_TAGGABLE);
    expect(lookupX).not.toHaveBeenCalled();
  });

  it("generates when short, inserts verified rows after the existing order", async () => {
    const rows = [row({ id: "r1", name: "Old One", display_order: 4, catalyst_profile_id: "old", linked_x_handle: "@old" })];
    const { deps, inserted } = fakeDeps({
      rows,
      generate: async () => ({ data: { catalysts: [cand("Jane Doe", "jane"), cand("Kai Lee", "kai")] }, searches: 4 }),
    });
    const out = await runCatalystResearch("pod", "nom", deps);
    expect(out).toMatchObject({ status: "done", found: 2, searches: 4 });
    expect(inserted[0].pair).toBe("pod:nom");
    expect(inserted[0].drafts.map((d) => d.displayOrder)).toEqual([5, 6]);
    expect(inserted[0].drafts[0]).toMatchObject({ catalystProfileId: "jane", xHandle: "@jane", createdBy: "platform" });
  });

  it("an empty but healthy run is done with found 0", async () => {
    const { deps } = fakeDeps();
    expect(await runCatalystResearch("pod", "nom", deps)).toMatchObject({ status: "done", found: 0 });
  });

  it("fails (6h retry) when nobody was saved because the X lookup was down", async () => {
    const { deps } = fakeDeps({
      generate: async () => ({ data: { catalysts: [cand("Jane Doe", "jane")] }, searches: 1 }),
      resolver: {
        findProfileByHandle: async () => null,
        findProfilesByName: async () => [],
        lookupX: async () => { throw new Error("apify down"); },
        createProfileFromX: async (h) => profile(h),
      },
    });
    expect(await runCatalystResearch("pod", "nom", deps)).toMatchObject({ status: "failed", error: "x_lookup_unavailable" });
  });

  it("records a thrown generation as failed", async () => {
    const { deps, finalized } = fakeDeps({ generate: async () => { throw new Error("quota"); } });
    expect(await runCatalystResearch("pod", "nom", deps)).toMatchObject({ status: "failed", error: "quota" });
    expect(finalized[0].status).toBe("failed");
  });
});

describe("final review fixes: outages retry", () => {
  it("fails (6h retry) when an outage left it short of the target, even after saving one", async () => {
    const { deps } = fakeDeps({
      generate: async () => ({
        data: { catalysts: [cand("Jane Doe", "jane"), cand("Kai Lee", "kai"), cand("Ann Roe", "ann")] },
        searches: 1,
      }),
      resolver: {
        findProfileByHandle: async (h) => (h === "@jane" ? profile("jane") : null),
        findProfilesByName: async () => [],
        lookupX: async () => { throw new Error("apify down"); },
        createProfileFromX: async (h) => profile(h),
      },
    });
    expect(await runCatalystResearch("pod", "nom", deps)).toMatchObject({ status: "failed", found: 1, error: "x_lookup_unavailable" });
  });
});

describe("researchSeedContext", () => {
  it("asks the model for people and organizations, not people only", () => {
    expect(researchSeedContext("pod", "nom", "@saylor")).toEqual({
      podcast_id: "pod",
      profile_id: "nom",
      x_handle: "@saylor",
      catalyst_kinds: ["person", "org"],
    });
  });
});
