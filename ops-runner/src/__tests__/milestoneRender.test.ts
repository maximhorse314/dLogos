import { MAX_POST_LENGTH, MilestoneRenderError, renderEventPost } from "../services/milestones/render";
import type { MilestoneEventRow, MilestoneRuleRow, MilestoneStore } from "../services/milestones/types";

const PODCAST = { id: "pod-1", name: "The Joe Rogan Experience", slug: "the-joe-rogan-experience" };
const PROFILE = {
  id: "prof-1",
  first_name: "Naval",
  last_name: "Ravikant",
  username: "naval",
  slug: "naval-ravikant",
  x_handle: "@naval",
};

function event(over: Partial<MilestoneEventRow> = {}): MilestoneEventRow {
  return {
    id: "ev-1",
    rule_key: "nomination.votes",
    entity_type: "nomination",
    podcast_id: PODCAST.id,
    profile_id: PROFILE.id,
    threshold: 5,
    metric_value: 30,
    set_hash: null,
    attempts: 0,
    status: "claimed",
    created_at: new Date().toISOString(),
    error: null,
    ...over,
  };
}

function rule(over: Partial<MilestoneRuleRow> = {}): MilestoneRuleRow {
  return {
    rule_key: "nomination.votes",
    entity_type: "nomination",
    enabled: true,
    ladder: [5, 10],
    cadence: null,
    ...over,
  };
}

function store(over: Partial<MilestoneStore> = {}): MilestoneStore {
  const base: Partial<MilestoneStore> = {
    getPodcast: async () => PODCAST,
    getProfile: async () => PROFILE,
    getDefaultTemplate: async () => null,
    getOverride: async () => null,
  };
  return { ...base, ...over } as MilestoneStore;
}

describe("renderEventPost", () => {
  it("renders the THRESHOLD, not metric_value", async () => {
    // A bulk import crosses five rungs at once: the 5-rung row carries
    // threshold = 5 and metric_value = 30. The milestone is the rung.
    const out = await renderEventPost(event({ threshold: 5, metric_value: 30 }), rule(), store());
    expect(out.content).toContain("5 fans want @naval");
    expect(out.content).not.toContain("30 fans");
  });

  it("links to the nomination page when the event names both a show and a guest", async () => {
    const out = await renderEventPost(event(), rule(), store(), { appBaseUrl: "https://dlogos.xyz" });
    expect(out.content).toContain(
      "https://dlogos.xyz/podcasts/the-joe-rogan-experience/guests/naval-ravikant",
    );
  });

  it("links to the show page for a show-only event", async () => {
    const out = await renderEventPost(
      event({ rule_key: "podcast.votes", entity_type: "podcast", profile_id: null, threshold: 50 }),
      rule({ rule_key: "podcast.votes", entity_type: "podcast" }),
      store(),
      { appBaseUrl: "https://dlogos.xyz" },
    );
    expect(out.content).toBe(
      "50 votes for guests fans want on The Joe Rogan Experience. See the board: https://dlogos.xyz/podcasts/the-joe-rogan-experience",
    );
  });

  it("links to the profile page for a speaker event", async () => {
    const out = await renderEventPost(
      event({ rule_key: "speaker.votes", entity_type: "speaker", podcast_id: null, threshold: 100 }),
      rule({ rule_key: "speaker.votes", entity_type: "speaker" }),
      store(),
      { appBaseUrl: "https://dlogos.xyz" },
    );
    expect(out.content).toContain("https://dlogos.xyz/profiles/naval-ravikant");
    expect(out.content).toContain("100 votes across shows for @naval");
  });

  it("degrades the handle to the person's name when they have no X handle", async () => {
    const out = await renderEventPost(
      event(),
      rule(),
      store({ getProfile: async () => ({ ...PROFILE, x_handle: null }) }),
    );
    expect(out.content).toContain("5 fans want Naval Ravikant on");
  });

  it("prefers the entity's template override over the default", async () => {
    const out = await renderEventPost(
      event(),
      rule(),
      store({ getOverride: async () => ({ template_override: "Custom: {{vote_count}} for {{podcast_name}}", muted: false }) }),
    );
    expect(out.content).toBe("Custom: 5 for The Joe Rogan Experience");
  });

  it("prefers the DB default template over the registry's", async () => {
    const out = await renderEventPost(
      event(),
      rule(),
      store({ getDefaultTemplate: async () => ({ template: "DB says {{vote_count}}", enabled: true }) }),
    );
    expect(out.content).toBe("DB says 5");
  });

  it("refuses when the default template is disabled, rather than posting the registry text an admin turned off", async () => {
    await expect(
      renderEventPost(
        event(),
        rule(),
        store({ getDefaultTemplate: async () => ({ template: "DB says {{vote_count}}", enabled: false }) }),
      ),
    ).rejects.toThrow(/disabled/i);
  });

  it("fails loudly on a missing variable rather than posting a hole", async () => {
    // podcast.leaderboard declares top3; with no board recomputed there is nothing
    // to put there, and "most requested guests: ." is worse than no post at all.
    const err = await renderEventPost(
      event({ rule_key: "podcast.leaderboard", entity_type: "podcast", profile_id: null, threshold: null }),
      rule({ rule_key: "podcast.leaderboard", entity_type: "podcast", ladder: null, cadence: "week" }),
      store(),
    ).catch((e) => e);
    expect(err).toBeInstanceOf(MilestoneRenderError);
    expect(String(err.message)).toMatch(/top3/);
  });

  it("renders the recomputed board when one is supplied", async () => {
    const out = await renderEventPost(
      event({ rule_key: "podcast.leaderboard", entity_type: "podcast", profile_id: null, threshold: null }),
      rule({ rule_key: "podcast.leaderboard", entity_type: "podcast", ladder: null, cadence: "week" }),
      store(),
      { top3: ["Naval Ravikant", "Michael Saylor", "Lex Fridman"] },
    );
    expect(out.content).toContain("1. Naval Ravikant, 2. Michael Saylor, 3. Lex Fridman");
  });

  it("refuses a ladder event that carries no threshold instead of printing 0", async () => {
    const err = await renderEventPost(event({ threshold: null }), rule(), store()).catch((e) => e);
    expect(err).toBeInstanceOf(MilestoneRenderError);
    expect(String(err.message)).toMatch(/threshold/);
  });

  it("refuses a post over 280 characters, since milestone_posts.content has no length check", async () => {
    const long = `Custom {{vote_count}} ${"x".repeat(300)}`;
    const err = await renderEventPost(
      event(),
      rule(),
      store({ getOverride: async () => ({ template_override: long, muted: false }) }),
    ).catch((e) => e);
    expect(err).toBeInstanceOf(MilestoneRenderError);
    expect(String(err.message)).toContain(String(MAX_POST_LENGTH));
  });

  it("refuses when the entity the event points at is gone", async () => {
    await expect(
      renderEventPost(event(), rule(), store({ getPodcast: async () => null })),
    ).rejects.toBeInstanceOf(MilestoneRenderError);
  });
});
