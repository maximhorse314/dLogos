jest.mock("@/lib/services/callService", () => ({ callService: jest.fn(async () => ({ data: [] })) }));
import { callService } from "@/lib/services/callService";
import { addCatalysts } from "@/services/catalysts";
import { CAMPAIGN_SEED_SECTIONS, getCampaignSeedSection } from "../campaigns/seeding/sections";

// No x_handle: SeedWriteCtx deliberately has none. Nominee/speaker identity is
// the profile id and the DB triggers derive every handle column from it.
const ctx = { podcast_id: "pod1", profile_id: "profile1", attribution_id: "attr1" };

describe("CAMPAIGN_SEED_SECTIONS formatRows", () => {
  it("why_this_matters: maps to a single podcast_nomination_metadata row keyed by nominee_profile_id", () => {
    const section = getCampaignSeedSection("why_this_matters")!;
    const rows = section.formatRows({ why_this_matters: "Because.", sources: [{ title: "Source", url: "https://a.com" }] }, ctx);
    expect(rows[0]).toMatchObject({ podcast_id: "pod1", nominee_profile_id: "profile1", why_this_matters: "Because." });
    expect(Array.isArray(rows[0].sources)).toBe(true);
  });

  it("topics_questions: maps items to topics rows stamped with attribution + source", () => {
    const section = getCampaignSeedSection("topics_questions")!;
    const rows = section.formatRows({ items: [{ type: "question", title: "Why now?" }] }, ctx);
    expect(rows).toEqual([
      // categories/tags are always present, defaulting to [] for an item the model left
      // unclassified — the columns are written on every insert, never omitted.
      { type: "question", title: "Why now?", description: null, podcast_id: "pod1", speaker_profile_id: "profile1", creator_id: "attr1", source: "ai", categories: [], tags: [] },
    ]);
  });

  it("embedded_media (nomination): show_on_nomination true, others false", () => {
    const section = getCampaignSeedSection("embedded_media")!;
    const rows = section.formatRows({ items: [{ url: "https://x.com/guest/status/1", description: "A post" }] }, ctx);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      podcast_id: "pod1", nominee_profile_id: "profile1", asset_url: "https://x.com/guest/status/1",
      asset_type: "media", show_on_podcast: false, show_on_speaker: false, show_on_nomination: true,
      creator_id: "attr1", approver_id: "attr1",
    });
  });

  it("speaker_bio: single-row profiles UPDATE by profile_id", () => {
    const section = getCampaignSeedSection("speaker_bio")!;
    const rows = section.formatRows({ bio: "A great speaker." }, ctx);
    expect(rows).toEqual([{ id: "profile1", bio: "A great speaker." }]);
  });

  it("speaker_embedded_media: podcast_id null, show_on_speaker true, keyed by nominee_profile_id", () => {
    const section = getCampaignSeedSection("speaker_embedded_media")!;
    const rows = section.formatRows({ items: [{ url: "https://youtube.com/watch?v=abc", description: "Clip" }] }, ctx);
    expect(rows[0]).toMatchObject({
      podcast_id: null, nominee_profile_id: "profile1", asset_type: "media",
      show_on_podcast: false, show_on_speaker: true, show_on_nomination: false,
    });
  });

  it("clips_highlights (podcast): podcast_id set, no nominee, show_on_podcast true, forced asset_type media", () => {
    const section = getCampaignSeedSection("clips_highlights")!;
    const rows = section.formatRows({ items: [{ url: "https://example.com/deep-dive", description: "A link, not media" }] }, ctx);
    expect(rows[0]).toMatchObject({ podcast_id: "pod1", nominee_profile_id: null, show_on_podcast: true, show_on_speaker: false, show_on_nomination: false, asset_type: "media" });
  });

  it("deep_dives (podcast): forced asset_type link even for an x.com URL", () => {
    const section = getCampaignSeedSection("deep_dives")!;
    const rows = section.formatRows({ items: [{ url: "https://x.com/guest/status/1", description: "still a link here" }] }, ctx);
    expect(rows[0]).toMatchObject({ asset_type: "link", show_on_podcast: true });
  });

  it("categories: filters out invalid taxonomy slugs", () => {
    const section = getCampaignSeedSection("categories")!;
    const rows = section.formatRows({ categories: ["ai", "not-a-real-slug", "ml"], tags: [] }, ctx);
    expect(rows).toEqual([{ id: "pod1", categories: ["ai", "ml"], tags: [] }]);
  });

  it("categories: normalizes, dedupes and caps tags alongside the categories", () => {
    const section = getCampaignSeedSection("categories")!;
    const rows = section.formatRows(
      {
        categories: ["ai"],
        // "  AI   Safety " and "ai safety" collapse to one chip keeping the FIRST
        // spelling; the 4th tag is dropped by the 3-tag cap.
        tags: ["  AI   Safety ", "ai safety", "#Alignment", "Interpretability", "Compute"],
      },
      ctx,
    );
    expect(rows).toEqual([
      { id: "pod1", categories: ["ai"], tags: ["AI Safety", "Alignment", "Interpretability"] },
    ]);
  });

  it("categories: rejects more categories than the podcast cap allows", () => {
    // The cap is enforced by the schema inside formatRows, so an over-long list throws
    // rather than being silently truncated — see schemas/seeding/taxonomy.ts.
    const section = getCampaignSeedSection("categories")!;
    expect(() =>
      section.formatRows({ categories: ["ai", "ml", "crypto", "space", "physics", "biology"], tags: [] }, ctx),
    ).toThrow();
  });

  it("topics_questions: writes PER-ITEM categories and tags, capped at the topic caps", () => {
    const section = getCampaignSeedSection("topics_questions")!;
    const rows = section.formatRows(
      {
        items: [
          // 3 categories offered, topic cap is 2; the bogus slug is dropped first.
          { type: "question", title: "Q1", categories: ["ai", "not-a-slug", "ml", "physics"], tags: ["  Alignment ", "alignment"] },
          // An item with no taxonomy at all stays valid — the fields are optional.
          { type: "statement", title: "S1" },
        ],
      },
      ctx,
    );
    expect(rows[0]).toMatchObject({ title: "Q1", categories: ["ai", "ml"], tags: ["Alignment"] });
    expect(rows[1]).toMatchObject({ title: "S1", categories: [], tags: [] });
  });

  it("podcast_topics_questions: same per-item taxonomy on the podcast-level variant", () => {
    const section = getCampaignSeedSection("podcast_topics_questions")!;
    const rows = section.formatRows(
      { items: [{ type: "question", title: "Q", categories: ["philosophy"], tags: ["Ethics"] }] },
      ctx,
    );
    // speaker_x_handle stays an explicit null — that is how checkMissingPodcastSections
    // recognises a podcast-level topic.
    expect(rows[0]).toMatchObject({ speaker_x_handle: null, categories: ["philosophy"], tags: ["Ethics"] });
  });

  it("nomination_tags: upserts tags on the metadata row and writes NO categories", () => {
    // The nomination surface has no categories column — they are derived on read. A
    // `categories` key here would be rejected by the write policy, so its absence is
    // part of the contract, not an omission.
    const section = getCampaignSeedSection("nomination_tags")!;
    const rows = section.formatRows({ tags: ["Sentencing Reform", "sentencing reform", "Parole"] }, ctx);
    expect(rows).toEqual([
      { podcast_id: "pod1", nominee_profile_id: "profile1", tags: ["Sentencing Reform", "Parole"] },
    ]);
    expect("categories" in rows[0]).toBe(false);
  });

  it("nomination_tags: rejects a category, so a derived-only surface cannot store one", () => {
    const section = getCampaignSeedSection("nomination_tags")!;
    expect(() => section.formatRows({ categories: ["ai"], tags: ["Parole"] }, ctx)).toThrow();
  });

  it("speaker_categories: writes to the PROFILE id, not the podcast id", () => {
    // The speaker surface is keyed by profile_id — a row keyed by podcast_id here would
    // update the wrong table's row silently, since both columns are uuids.
    const section = getCampaignSeedSection("speaker_categories")!;
    const rows = section.formatRows(
      { categories: ["ai", "not-a-real-slug"], tags: ["  Alignment  Research ", "alignment research"] },
      ctx,
    );
    expect(rows).toEqual([
      // Invalid slug dropped; the duplicate tag collapses to one, first spelling kept.
      { id: "profile1", categories: ["ai"], tags: ["Alignment Research"] },
    ]);
  });

  it("host_and_socials: writes social links only (generated hosts are not written)", () => {
    const section = getCampaignSeedSection("host_and_socials")!;
    const rows = section.formatRows({ hosts: [{ name: "Host One", x_handle: "HostOne" }], social_links: [{ name: "X", url: "https://x.com/hostone" }] }, ctx);
    expect(rows).toEqual([{ id: "pod1", social_links: [{ name: "X", url: "https://x.com/hostone" }] }]);
  });

  it("similar_podcasts: maps slug/name/reason to slug/name/description", () => {
    const section = getCampaignSeedSection("similar_podcasts")!;
    const rows = section.formatRows({ similar_pods: [{ slug: "other-show", name: "Other Show", reason: "Same niche" }] }, ctx);
    expect(rows).toEqual([{ id: "pod1", similar_pods: [{ slug: "other-show", name: "Other Show", description: "Same niche" }] }]);
  });

  // Regression: this section was declared `update`, which wrote a top-level
  // `podcasts.similar_pods` column that does not exist — similar pods live inside
  // the podcasts.page_config JSONB. Every activation attempted it and every one
  // failed validation. It must be a `merge` so the sibling page_config keys other
  // sections write are not clobbered.
  it("similar_podcasts is a page_config merge, not a column update", () => {
    expect(getCampaignSeedSection("similar_podcasts")!.action).toBe("merge");
  });

  it("catalysts: stamps display_order by array index and created_by from ctx", () => {
    const section = getCampaignSeedSection("catalysts")!;
    const rows = section.formatRows({ catalysts: [{ name: "A", comment: "c1" }, { name: "B", comment: "c2" }] }, ctx);
    expect(rows.map((r) => r.displayOrder)).toEqual([0, 1]);
    expect(rows.every((r) => r.createdBy === "attr1")).toBe(true);
  });

  it("getCampaignSeedSection returns undefined for an unknown id", () => {
    expect(getCampaignSeedSection("not_a_real_section")).toBeUndefined();
  });

  // The regression guard for X-less seeding. Every nominee-scoped handle column
  // is derived by a BEFORE trigger from the profile id, so writing one ourselves
  // is at best redundant and at worst fatal: '' fails the table CHECK, and a
  // value that disagrees with the profile trips the trigger's "must agree" branch.
  // Asserted across the whole registry so a new section can't reintroduce it.
  it("no section ever writes a nominee handle column — the DB trigger derives it", () => {
    const FIXTURES: Record<string, unknown> = {
      "nomination.why_this_matters": { why_this_matters: "It matters.", sources: [] },
      "nomination.tags": { tags: ["Sentencing Reform"] },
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
      "podcast.deep_dives": { items: [{ url: "https://example.com/d", description: "d" }] },
      "speaker.bio": { bio: "A great speaker." },
      "speaker.categories": { categories: ["ai"] },
      "speaker.socials": { items: [] },
    };

    // Guards the sweep itself: a new section whose promptKey has no fixture above would
    // otherwise be handed `undefined`, and several formatRows would happily produce a
    // row from it — so the loop would silently stop covering that section.
    for (const section of Object.values(CAMPAIGN_SEED_SECTIONS)) {
      expect(Object.keys(FIXTURES)).toContain(section.promptKey);
    }

    for (const [sectionId, section] of Object.entries(CAMPAIGN_SEED_SECTIONS)) {
      const rows = section.formatRows(FIXTURES[section.promptKey], ctx);
      for (const row of rows) {
        expect({ sectionId, hasXHandle: "x_handle" in row }).toEqual({ sectionId, hasXHandle: false });
        // podcast_topics_questions writes an explicit NULL to mark a topic as
        // podcast-level (both identity columns NULL), which is how
        // checkMissingPodcastSections distinguishes it. Any other section must
        // not carry the column at all.
        if (sectionId !== "podcast_topics_questions") {
          expect({ sectionId, hasSpeakerHandle: "speaker_x_handle" in row }).toEqual({ sectionId, hasSpeakerHandle: false });
        }
      }
    }
  });
});

it("catalysts: links the profile and writes through the catalysts core", async () => {
  const section = getCampaignSeedSection("catalysts")!;
  expect(section.action).toBe("service");
  const ctx = { podcast_id: "pod", profile_id: "nom", attribution_id: "a" };
  const rows = section.formatRows(
    { catalysts: [{ name: "Jane Doe", comment: "c", x_handle: "janedoe", catalyst_profile_id: "11111111-1111-1111-1111-111111111111" }] },
    ctx,
  );
  expect(rows[0]).toMatchObject({ catalystProfileId: "11111111-1111-1111-1111-111111111111", displayOrder: 0 });
  await section.write!(rows, ctx);
  expect(callService).toHaveBeenCalledWith(addCatalysts, { podcastId: "pod", nomineeProfileId: "nom", drafts: rows });
});
