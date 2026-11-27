import type { PromptKey } from "@/constants/ai_prompt_registry";

// Predictable, schema-valid dummy output for each seeding prompt key, returned by
// the generate endpoint's DEBUG mode (see debugGenerate.ts) instead of calling a
// real LLM. Lets us emulate the full Configure → Generate → Review → Save flow in
// non-production environments with zero LLM cost and deterministic data.
//
// INVARIANT (enforced by debugFixtures.test.ts): every PromptKey has a fixture
// here AND that fixture parses against promptRegistry[key].outputSchema. Adding a
// new seeding section therefore requires adding its fixture, or the test fails.
const DEBUG_FIXTURES: Record<PromptKey, unknown> = {
  "nomination.why_this_matters": {
    why_this_matters:
      "[DEBUG] This conversation matters because the guest sits at the intersection of the host's core themes — a concrete, verifiable rationale generated in debug mode.",
    sources: [
      { title: "[DEBUG] Supporting source one", url: "https://example.com/debug/source-1" },
      { title: "[DEBUG] Supporting source two", url: "https://example.com/debug/source-2" },
    ],
  },
  "nomination.topics_questions": {
    items: [
      // Taxonomy on the items so the debug path exercises the per-topic write too.
      { type: "question", title: "[DEBUG] What first drew you to this field?", description: "Opening, biographical.", categories: ["ai"], tags: ["Debug Topic Tag"] },
      { type: "statement", title: "[DEBUG] The most misunderstood idea in your work.", description: "Provocative framing." },
      { type: "question", title: "[DEBUG] Where do you think the consensus is wrong?" },
    ],
  },
  "nomination.embedded_media": {
    items: [
      { url: "https://example.com/debug/post-1", description: "[DEBUG] A representative post about the guest." },
      { url: "https://example.com/debug/post-2", description: "" },
    ],
  },
  "nomination.updates": {
    updates: [
      { title: "[DEBUG] First update", content: "[DEBUG] A short, recent development relevant to this nomination." },
      { title: "", content: "[DEBUG] A second update with no title to exercise the default." },
    ],
  },
  "nomination.catalysts": {
    catalysts: [
      {
        name: "[DEBUG] Jane Catalyst",
        comment: "[DEBUG] Why this person is a catalyst for the conversation.",
        descriptor: "Researcher",
        social_url: "https://example.com/debug/jane",
        image_url: "https://example.com/debug/jane.jpg",
        type: "person",
        x_handle: "",
        catalyst_profile_id: null,
      },
    ],
  },
  // --- Podcast surface ---
  "podcast.description": {
    description:
      "[DEBUG] A deeply-reported show where the host interrogates the ideas shaping technology, science, and society — generated in debug mode.",
  },
  "podcast.categories": {
    // Valid taxonomy slugs (constants/categories.ts) so formatRows' valid-slug
    // filter keeps them. Kept under the 5-category cap; tags are freeform display
    // names, so they only have to survive normalization.
    categories: ["ai", "economics", "philosophy"],
    tags: ["Debug Tag", "AI Policy"],
  },
  "nomination.tags": {
    // Tags-only surface: `categories` must be absent or empty or the schema rejects it.
    tags: ["Debug Tag", "Sentencing Reform"],
  },
  "podcast.episode_taxonomy": {
    // The episode_ids MUST be syntactically valid UUIDs: both formatRows
    // implementations drop any id that is not one, so a placeholder like
    // "debug-episode-1" would yield zero rows and the section would report
    // `no_content` instead of exercising the write path in debug mode.
    //
    // They are deliberately NOT real ids — nothing matches them, so a debug run
    // updates no rows, which is the point of debug mode. Per-episode caps are 2
    // categories / 3 tags (the `topic` surface).
    episodes: [
      {
        episode_id: "00000000-0000-4000-8000-000000000001",
        categories: ["ai", "philosophy"],
        tags: ["Debug Episode Tag"],
      },
      {
        episode_id: "00000000-0000-4000-8000-000000000002",
        categories: ["economics"],
        tags: ["Debug Episode Tag", "Monetary Policy"],
      },
    ],
  },
  "speaker.categories": {
    // Same 5-category / freeform-tag shape as podcast.categories — the speaker surface
    // shares the caps, only the subject differs.
    categories: ["ai", "philosophy"],
    tags: ["Debug Tag", "Alignment Research"],
  },
  "podcast.host_and_socials": {
    hosts: [
      { name: "[DEBUG] Alex Host", x_handle: "@debughost" },
      { name: "[DEBUG] Sam Cohost", x_handle: "@debugcohost" },
    ],
    social_links: [
      { name: "X", url: "https://x.com/debughost" },
      { name: "Website", url: "https://example.com/debug-show" },
    ],
  },
  "podcast.similar_podcasts": {
    similar_pods: [
      { slug: "debug-show-one", name: "[DEBUG] Show One", reason: "Overlapping themes and guests." },
      { slug: "debug-show-two", name: "[DEBUG] Show Two", reason: "Similar long-form interview format." },
    ],
  },
  "podcast.clips_highlights": {
    items: [
      { url: "https://youtube.com/watch?v=debug1", description: "[DEBUG] A standout clip from the show." },
      { url: "https://x.com/debug/status/2", description: "" },
    ],
  },
  "podcast.deep_dives": {
    items: [
      { url: "https://example.com/debug/deep-dive-1", description: "[DEBUG] A long-read that complements the show." },
    ],
  },
  "podcast.topics_questions": {
    items: [
      { type: "question", title: "[DEBUG] What recurring theme defines this show?", description: "Framing.", categories: ["ai", "philosophy"], tags: ["Debug Topic Tag"] },
      { type: "statement", title: "[DEBUG] The show's most contrarian take.", description: "" },
    ],
  },
  // --- Speaker surface ---
  "speaker.bio": {
    bio: "[DEBUG] A researcher and writer whose work sits at the crossroads of technology and society — this biography was generated in debug mode.",
  },
  // Polls. The probe fixture returns has_news TRUE so the debug path exercises
  // the full generate → write chain; the skip branch is covered by unit tests
  // rather than by making every debug run a no-op.
  "polls.trending_probe": {
    has_news: true,
    summary: "Debug fixture: a placeholder news summary for local runs.",
    items: [
      {
        title: "Debug fixture headline",
        url: "https://example.com/debug-fixture",
        publisher: "Fixture Wire",
        published_at: "2026-01-01",
      },
    ],
  },
  "polls.generate": {
    question: "Which format should the next episode take?",
    stake: "Sets the shape the room pitches to the show.",
    kind: "format",
    options: [
      { label: "Long-form, no cuts" },
      { label: "Tighter, two hours" },
      { label: "Split into two parts" },
    ],
    categories: ["crypto"],
    evidence: [
      {
        title: "Debug fixture headline",
        url: "https://example.com/debug-fixture",
        publisher: "Fixture Wire",
        published_at: "2026-01-01",
      },
    ],
  },
  "speaker.socials": {
    items: [
      { name: "X", url: "https://x.com/debugspeaker" },
      { name: "Website", url: "https://example.com/debug-speaker" },
    ],
  },
  "speaker.embedded_media": {
    items: [
      { url: "https://x.com/debug/status/1", description: "[DEBUG] A representative post about the speaker." },
      { url: "https://youtube.com/watch?v=debugspk", description: "" },
    ],
  },
  // --- Campaign surface ---
  "campaign.liteOverview": {
    why_this_campaign:
      "[DEBUG] This campaign exists because the guest and host sit at the center of a live, unresolved public question — generated in debug mode.",
    lite_campaign_goal:
      "[DEBUG] Use one invitation post, one research thread, and catalyst outreach to create credible public demand for this conversation.",
    editorial_guardrails: ["[DEBUG] Do not declare a verdict on the underlying dispute."],
    debate_spine: "",
    proof_threshold: [],
  },
  // --- Podcast index (not seeding; build-enforced like every key) ---
  "episode.speakers": {
    speakers: [
      { label: "S0", candidate_key: null, name: "[DEBUG] Host Name", role: "host", confidence: 0.9, descriptor: "", evidence: "[DEBUG] I am Host Name" },
    ],
  },
  "speakers.resolve_tiebreak": { choice: null, reason: "[DEBUG] neither profile fits" },
  "speakers.identify_pick": { key: null, phrase: "" },
};

export function debugFixtureFor(promptKey: PromptKey): unknown {
  return DEBUG_FIXTURES[promptKey];
}

export { DEBUG_FIXTURES };
