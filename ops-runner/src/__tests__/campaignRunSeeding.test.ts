// Resolution (catalyst X checks) has its own suites; here generation output passes straight through.
jest.mock("../services/structured/postGenerate", () => ({
  postGenerate: jest.fn(async (_k: string, data: unknown) => ({ data })),
}));
jest.mock("@/services/appConfig", () => ({ getSeedingGuardrails: jest.fn() }));
jest.mock("../campaigns/seeding/hydrateVariables", () => ({
  hydrateVariables: jest.fn(() => Promise.resolve({})),
  normalizeHandle: jest.requireActual("../campaigns/seeding/hydrateVariables").normalizeHandle,
}));
jest.mock("@/services/seeding", () => ({
  ...jest.requireActual("@/services/seeding/missing"),
  missingNominationSections: jest.fn(),
  missingSpeakerSections: jest.fn(),
  missingPodcastSections: jest.fn(),
}));
jest.mock("../services/structured", () => ({ generateStructured: jest.fn() }));
jest.mock("../services/structured/debugGenerate", () => ({ runDebugGenerate: jest.fn() }));
jest.mock("../services/writes/execute", () => ({ executeOperation: jest.fn() }));
// Catalysts write through their service (the catalysts core), not the generic executor.
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/catalysts", () => ({ ...jest.requireActual("@/services/catalysts/add"), addCatalysts: jest.fn(async () => []) }));

import { getSeedingGuardrails } from "@/services/appConfig";
import {
  missingNominationSections,
  missingSpeakerSections,
  missingPodcastSections,
  NOMINATION_SECTION_IDS,
  SPEAKER_SECTION_IDS,
  PODCAST_SECTION_IDS,
} from "@/services/seeding";
import { generateStructured } from "../services/structured";
import { executeOperation } from "../services/writes/execute";
import { addCatalysts } from "@/services/catalysts";
import { hydrateVariables } from "../campaigns/seeding/hydrateVariables";
import { runCampaignSeeding } from "../campaigns/seeding/runCampaignSeeding";

function guardrails(overrides: Partial<{ adminManagementDisabled: boolean; opsRunnerSeedingDebug: boolean }> = {}) {
  return { adminManagementDisabled: false, opsRunnerSeedingDebug: false, environment: "development", ...overrides };
}

// Schema-valid dummy payload per promptKey, so the default generateStructured mock
// doesn't fail formatRows' zod parse regardless of which section is being seeded.
const FIXTURES: Record<string, unknown> = {
  "nomination.why_this_matters": { why_this_matters: "It matters.", sources: [] },
  "nomination.topics_questions": { items: [{ type: "question", title: "Why now?" }] },
  "podcast.topics_questions": { items: [{ type: "question", title: "Why now?" }] },
  "nomination.embedded_media": { items: [{ url: "https://x.com/a/status/1", description: "d" }] },
  "speaker.embedded_media": { items: [{ url: "https://x.com/a/status/1", description: "d" }] },
  "nomination.updates": { updates: [{ title: "t", content: "c" }] },
  "nomination.catalysts": { catalysts: [{ name: "A", comment: "c" }] },
  "podcast.description": { description: "A great show." },
  "podcast.categories": { categories: ["ai"] },
  "podcast.episode_taxonomy": { episodes: [{ episode_id: "00000000-0000-4000-8000-000000000001", categories: ["ai"], tags: ["Alignment"] }] },
  "podcast.host_and_socials": { hosts: [{ name: "Host" }], social_links: [] },
  "podcast.similar_podcasts": { similar_pods: [{ slug: "other-show" }] },
  "podcast.clips_highlights": { items: [{ url: "https://x.com/a/status/1", description: "d" }] },
  "podcast.deep_dives": { items: [{ url: "https://example.com/deep-dive", description: "d" }] },
  "speaker.bio": { bio: "A great speaker." },
  "speaker.categories": { categories: ["ai"], tags: ["Alignment"] },
  "speaker.socials": { items: [] },
  "nomination.tags": { tags: ["Prison Reform"] },
};

// Guards the FIXTURES map itself: a section whose promptKey is absent gets handed
// `undefined` by the generate mock, its formatRows zod parse throws, and the section
// silently reports status "failed" — which reads as a bug in the code under test rather
// than a gap in this fixture list. (That is exactly how nomination.tags and
// speaker.categories first showed up here.)
const ALL_SECTION_IDS = [...NOMINATION_SECTION_IDS, ...SPEAKER_SECTION_IDS, ...PODCAST_SECTION_IDS];

describe("runCampaignSeeding", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (missingNominationSections as jest.Mock).mockResolvedValue([]);
    (missingSpeakerSections as jest.Mock).mockResolvedValue([]);
    (missingPodcastSections as jest.Mock).mockResolvedValue([]);
    (generateStructured as jest.Mock).mockImplementation(({ promptKey }: { promptKey: string }) =>
      Promise.resolve({ data: FIXTURES[promptKey], stats: {} })
    );
    (executeOperation as jest.Mock).mockResolvedValue({ table: "t", action: "insert", items_affected: 1 });
  });

  it("has a generation fixture for every registered section", () => {
    // Without this, adding a section silently degrades every status assertion below.
    const { getCampaignSeedSection } = jest.requireActual("../campaigns/seeding/sections");
    for (const id of ALL_SECTION_IDS) {
      const section = getCampaignSeedSection(id);
      expect({ id, hasSection: !!section }).toEqual({ id, hasSection: true });
      expect({ id, hasFixture: Object.prototype.hasOwnProperty.call(FIXTURES, section.promptKey) }).toEqual({ id, hasFixture: true });
    }
  });

  it("returns disabled:true and does no work when admin_management_disabled", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails({ adminManagementDisabled: true }));
    const report = await runCampaignSeeding({ podcastId: "11111111-1111-1111-1111-111111111111", xHandle: "@guest", profileId: "22222222-2222-2222-2222-222222222222", attributionId: "33333333-3333-3333-3333-333333333333", isNewNomination: false });
    expect(report.disabled).toBe(true);
    expect(report.pages).toEqual([]);
    expect(missingNominationSections).not.toHaveBeenCalled();
  });

  it("skips the missing-data check entirely for a brand-new nomination and seeds every nomination section", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails());
    const report = await runCampaignSeeding({ podcastId: "11111111-1111-1111-1111-111111111111", xHandle: "@guest", profileId: "22222222-2222-2222-2222-222222222222", attributionId: "33333333-3333-3333-3333-333333333333", isNewNomination: true });

    expect(missingNominationSections).not.toHaveBeenCalled();
    const nomination = report.pages.find((p) => p.page === "nomination")!;
    expect(nomination.sections.map((s) => s.sectionId).sort()).toEqual([...NOMINATION_SECTION_IDS].sort());
    expect(nomination.sections.every((s) => s.status === "seeded")).toBe(true);
  });

  it("checks missing sections for an existing nomination and only seeds those", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails());
    (missingNominationSections as jest.Mock).mockResolvedValue(["catalysts"]);
    const report = await runCampaignSeeding({ podcastId: "11111111-1111-1111-1111-111111111111", xHandle: "@guest", profileId: "22222222-2222-2222-2222-222222222222", attributionId: "33333333-3333-3333-3333-333333333333", isNewNomination: false });

    expect(missingNominationSections).toHaveBeenCalledWith(expect.anything(), { podcastId: "11111111-1111-1111-1111-111111111111", profileId: "22222222-2222-2222-2222-222222222222" });
    const nomination = report.pages.find((p) => p.page === "nomination")!;
    const catalysts = nomination.sections.find((s) => s.sectionId === "catalysts")!;
    expect(catalysts.status).toBe("seeded");
    expect(addCatalysts).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ podcastId: "11111111-1111-1111-1111-111111111111", nomineeProfileId: "22222222-2222-2222-2222-222222222222" }));
    expect(executeOperation).not.toHaveBeenCalled();
    const others = nomination.sections.filter((s) => s.sectionId !== "catalysts");
    expect(others.every((s) => s.status === "already_seeded")).toBe(true);
    expect(others).toHaveLength(NOMINATION_SECTION_IDS.length - 1);
  });

  it("always runs the speaker check regardless of isNewNomination (no separate search-and-create bypass)", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails());
    (missingSpeakerSections as jest.Mock).mockResolvedValue(["speaker_embedded_media"]);
    const report = await runCampaignSeeding({ podcastId: "11111111-1111-1111-1111-111111111111", xHandle: "@guest", profileId: "22222222-2222-2222-2222-222222222222", attributionId: "33333333-3333-3333-3333-333333333333", isNewNomination: true });

    expect(missingSpeakerSections).toHaveBeenCalledWith(expect.anything(), { profileId: "22222222-2222-2222-2222-222222222222" });
    const speaker = report.pages.find((p) => p.page === "speaker")!;
    expect(speaker.sections.find((s) => s.sectionId === "speaker_embedded_media")!.status).toBe("seeded");
    expect(speaker.sections.filter((s) => s.status === "already_seeded")).toHaveLength(SPEAKER_SECTION_IDS.length - 1);
  });

  it("always checks the podcast page regardless of nomination/profile novelty", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails());
    (missingPodcastSections as jest.Mock).mockResolvedValue(["description"]);
    const report = await runCampaignSeeding({ podcastId: "11111111-1111-1111-1111-111111111111", xHandle: "@guest", profileId: "22222222-2222-2222-2222-222222222222", attributionId: "33333333-3333-3333-3333-333333333333", isNewNomination: true });

    expect(missingPodcastSections).toHaveBeenCalledWith(expect.anything(), { podcastId: "11111111-1111-1111-1111-111111111111" });
    const podcast = report.pages.find((p) => p.page === "podcast")!;
    expect(podcast.sections.find((s) => s.sectionId === "description")!.status).toBe("seeded");
  });

  it("marks a section failed (not thrown) when generation errors, without affecting sibling sections", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails());
    (missingNominationSections as jest.Mock).mockResolvedValue(["catalysts", "updates"]);
    (generateStructured as jest.Mock).mockImplementation(({ promptKey }) =>
      promptKey === "nomination.catalysts" ? Promise.reject(new Error("LLM boom")) : Promise.resolve({ data: { updates: [{ title: "t", content: "c" }] }, stats: {} })
    );

    const report = await runCampaignSeeding({ podcastId: "11111111-1111-1111-1111-111111111111", xHandle: "@guest", profileId: "22222222-2222-2222-2222-222222222222", attributionId: "33333333-3333-3333-3333-333333333333", isNewNomination: false });

    const nomination = report.pages.find((p) => p.page === "nomination")!;
    const catalysts = nomination.sections.find((s) => s.sectionId === "catalysts")!;
    const updates = nomination.sections.find((s) => s.sectionId === "updates")!;
    expect(catalysts).toMatchObject({ status: "failed", error: "LLM boom" });
    expect(updates.status).toBe("seeded");
  });

  it("uses debug generation (no generateStructured call) when opsRunnerSeedingDebug is on", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails({ opsRunnerSeedingDebug: true }));
    (missingNominationSections as jest.Mock).mockResolvedValue(["catalysts"]);
    const { runDebugGenerate } = require("../services/structured/debugGenerate");
    (runDebugGenerate as jest.Mock).mockResolvedValue({ result: { catalysts: [{ name: "A", comment: "c" }] } });

    const report = await runCampaignSeeding({ podcastId: "11111111-1111-1111-1111-111111111111", xHandle: "@guest", profileId: "22222222-2222-2222-2222-222222222222", attributionId: "33333333-3333-3333-3333-333333333333", isNewNomination: false });

    expect(generateStructured).not.toHaveBeenCalled();
    expect(runDebugGenerate).toHaveBeenCalledWith("nomination.catalysts");
    const nomination = report.pages.find((p) => p.page === "nomination")!;
    expect(nomination.sections.find((s) => s.sectionId === "catalysts")!.status).toBe("seeded");
  });

  it("marks a section failed when the DB write itself fails", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails());
    (missingPodcastSections as jest.Mock).mockResolvedValue(["description"]);
    (generateStructured as jest.Mock).mockResolvedValue({ data: { description: "New description" }, stats: {} });
    (executeOperation as jest.Mock).mockResolvedValue({ table: "podcasts", action: "update", items_affected: 0, error: "row not found" });

    const report = await runCampaignSeeding({ podcastId: "11111111-1111-1111-1111-111111111111", xHandle: "@guest", profileId: "22222222-2222-2222-2222-222222222222", attributionId: "33333333-3333-3333-3333-333333333333", isNewNomination: false });

    const podcast = report.pages.find((p) => p.page === "podcast")!;
    expect(podcast.sections.find((s) => s.sectionId === "description")).toMatchObject({ status: "failed", error: "row not found" });
  });

  it("seeds nomination + speaker + podcast the same way for an X-less guest (keyed on profileId, not xHandle)", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails());
    (missingNominationSections as jest.Mock).mockResolvedValue(["catalysts"]);
    (missingSpeakerSections as jest.Mock).mockResolvedValue(["speaker_embedded_media"]);
    (missingPodcastSections as jest.Mock).mockResolvedValue(["description"]);

    const report = await runCampaignSeeding({ podcastId: "11111111-1111-1111-1111-111111111111", xHandle: "", profileId: "22222222-2222-2222-2222-222222222222", attributionId: "33333333-3333-3333-3333-333333333333", isNewNomination: false });

    expect(missingNominationSections).toHaveBeenCalledWith(expect.anything(), { podcastId: "11111111-1111-1111-1111-111111111111", profileId: "22222222-2222-2222-2222-222222222222" });
    expect(missingSpeakerSections).toHaveBeenCalledWith(expect.anything(), { profileId: "22222222-2222-2222-2222-222222222222" });
    expect(missingPodcastSections).toHaveBeenCalledWith(expect.anything(), { podcastId: "11111111-1111-1111-1111-111111111111" });

    const podcast = report.pages.find((p) => p.page === "podcast")!;
    const nomination = report.pages.find((p) => p.page === "nomination")!;
    const speaker = report.pages.find((p) => p.page === "speaker")!;
    expect(podcast.sections.find((s) => s.sectionId === "description")!.status).toBe("seeded");
    expect(nomination.sections.find((s) => s.sectionId === "catalysts")!.status).toBe("seeded");
    expect(speaker.sections.find((s) => s.sectionId === "speaker_embedded_media")!.status).toBe("seeded");
  });

  it("reports all podcast sections already_seeded when nothing is missing", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails());
    const report = await runCampaignSeeding({ podcastId: "11111111-1111-1111-1111-111111111111", xHandle: "@guest", profileId: "22222222-2222-2222-2222-222222222222", attributionId: "33333333-3333-3333-3333-333333333333", isNewNomination: false });
    const podcast = report.pages.find((p) => p.page === "podcast")!;
    expect(podcast.sections).toHaveLength(PODCAST_SECTION_IDS.length);
    expect(podcast.sections.every((s) => s.status === "already_seeded")).toBe(true);
    expect(generateStructured).not.toHaveBeenCalled();
  });

  it("threads catalystKinds through to hydrateVariables' catalyst_kinds context field", async () => {
    (getSeedingGuardrails as jest.Mock).mockResolvedValue(guardrails());
    (missingNominationSections as jest.Mock).mockResolvedValue(["catalysts"]);
    (hydrateVariables as jest.Mock).mockClear();

    await runCampaignSeeding({
      podcastId: "11111111-1111-1111-1111-111111111111",
      xHandle: "@guest",
      profileId: "22222222-2222-2222-2222-222222222222",
      attributionId: "33333333-3333-3333-3333-333333333333",
      isNewNomination: false,
      catalystKinds: ["person", "org"],
    });

    expect(hydrateVariables).toHaveBeenCalledWith(
      "nomination.catalysts",
      expect.objectContaining({ catalyst_kinds: ["person", "org"] })
    );
  });
});
