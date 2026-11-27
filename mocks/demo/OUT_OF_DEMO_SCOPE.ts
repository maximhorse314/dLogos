// The living ledger of what demo mode intentionally does NOT mock, each entry
// with a reason. coverage.test.ts enforces that every .from("table") literal in
// app code is either seeded in FIXTURES or listed here. (No app code calls an
// rpc any more: coverage.test.ts fails on one.)
//
// "phase N" reasons reference docs/archive/superpowers/plans/2026-08-03-demo-mode/.

export const OUT_OF_DEMO_SCOPE = {
  // Tables read via .from() somewhere in the app but NOT seeded for the demo
  // journey. Build-enforced by coverage.test.ts: any .from("table") must be
  // either in FIXTURES (real rows or known-empty) or listed here with a reason.
  // In loose demo mode an un-listed table returns []+warn; in DEMO_STRICT it
  // throws. Move a table into FIXTURES when a phase brings its surface in scope.
  tables: {
    // Podcast index (docs/features/podcast-index/architecture.md): service-role tables that only
    // ops-runner's index process and the /admin "Podcast index" tab use; demo mode runs neither, and
    // nothing public reads them yet (P5). PGlite creates them empty from the generated DDL.
    podcast_tracking:
      "the watch list: read by the partner API, the video sweep (sync-watched) and ops-runner, none of which the demo journey reaches; the watch set is empty in demo",
    service_heartbeats: "the index process's heartbeat, written and read by ops-runner only",
    pipeline_spend: "the index's paid-call ledger (Deepgram, LLM, web search), written and summed by ops-runner only",
    profile_aliases: "the names a person is known by on a show, written by the /admin review panes and read by ops-runner",
    speaker_identify_queue: "the guest identification queue: ops-runner's identify loop and the /admin review panes",
    nomination_catalyst_research:
      "service-role run record for catalyst research, which demo mode never starts (services/catalysts requestCatalystResearch answers done there); readPairCatalysts reads it only for the research status, so empty is correct",
    // deprecated / dropped in prod
    reserved_profiles:
      "dropped in prod (migration 20260610100016); legacy code paths still select it - serve empty like prod",
    podcast_nomination_votes:
      "deprecated legacy votes table; new code must use nomination_signatures",
    podcast_nominations: "deprecated legacy nominations table",
    podcast_nomination_media: "deprecated (renamed to podcast_embedded_media)",
    podcast_nomination_research: "deprecated nomination research table",

    // storage bucket, not a DB table (multi-line .storage.from chain)
    avatars: "supabase storage bucket, not a table; handled by the storage fake",

    // admin dashboard / ops surfaces (off the public demo journey; admin is
    // also email-gated to @dlogos.xyz which the demo user is not) - phase 14
    admin_entity_notes: "Admin Hub notes: seeded empty (known-empty), so an admin's note (any @dlogos.xyz email code in demo) is written and listed in-session",
    analytics: "admin metrics (v1); admin surface out of core demo journey",
    ai_prompts: "admin AI prompt management; admin surface",
    generated_infographics: "admin infographic generation; admin surface",
    feedbacks: "admin feedback inbox; admin surface",
    organization_suggestions: "org suggestions; admin/ops surface",
    web_people_searches: "web-people search cache (create-nominee); admin/enrichment surface",
    web_search_calls:
      "web-people search usage/cost ledger; write-only telemetry behind the same LLM boundary demo mode already stubs",
    partner_api_tokens:
      "partner API bearer tokens (admin-minted, service-role); the partner episode API is server-to-server, off the demo journey",
    partner_api_requests:
      "partner API usage/cap ledger; same server-to-server surface as partner_api_tokens",

    // episodes / worker pipeline (episodes + breakdown fixtured in phase 12;
    // these remaining ones stay out of scope)
    podcast_episodes: "legacy taddy episodes table (deprecated; new code uses `episodes`)",
    podcast_moments: "episode moment-clipping (not on the demo episode page)",
    episode_jobs: "worker episode pipeline queue (admin/worker)",
    episode_comment_likes: "episode comment engagement (comments seeded empty)",
    episode_comment_reports: "episode comment moderation (admin)",

    // milestone tweets + social-feed automation (admin/ops, DB-trigger driven).
    // milestone_thresholds / _tweet_templates / _tweet_history were DROPPED by
    // 20260820100004 along with the legacy admin tab that read them; their
    // entries went with them rather than being left as a ledger of tables that
    // no longer exist. milestone_tweet_config stays: 20260820100001 hung
    // `x_posting_enabled` on that same singleton row, so it is the master
    // switch's home and the new settings route reads it.
    milestone_tweet_config: "milestone posting config (admin/ops); holds the phase-3b master switch",
    campaign_milestone_thresholds: "campaign milestone-tweet system",
    campaign_milestone_tweet_config: "campaign milestone-tweet system",
    campaign_milestone_tweet_history: "campaign milestone-tweet system",
    campaign_milestone_tweet_templates: "campaign milestone-tweet system",
    // Admin Hub phase 3b: the milestone posting tables. Read and written ONLY by
    // /api/v2/admin/hub/{milestones,milestone-override,post,posts/[id]/*}, all
    // @dlogos.xyz-gated and service-role, and by ops-runner (a separate
    // deployable). Demo mode has no admin session, and the hub's demo story is
    // its own mock source (components/admin/hub/data/mock.ts) rather than these
    // routes.
    milestone_rules: "Admin Hub milestone rules; admin-only, service-role, mocked by the hub's own mock source",
    milestone_templates: "Admin Hub milestone post templates; same admin-only reason",
    milestone_entity_overrides: "Admin Hub per-page milestone mute/override; same admin-only reason",
    milestone_events: "Admin Hub detected milestones; written by pg triggers and read by admin-only routes",
    milestone_posts: "Admin Hub posts to X; written by ops-runner, read by admin-only routes",
    campaign_social_feed_config: "campaign social-feed automation (admin)",
    campaign_social_moments: "campaign social-feed automation (admin)",
    kol_moments: "KOL moments feed (admin/social)",
    tweets: "tweet records (milestone/social automation)",

    // deeper campaign features not on the core campaign sign journey - phase 15
    campaign_appearances: "campaign appearances section (not on core sign journey)",
    campaign_updates: "campaign updates section",
    campaign_podcast_nominations: "campaign podcast-nomination voting",
    campaign_podcast_votes: "campaign podcast votes",
    campaign_speaker_votes: "campaign speaker votes",
    campaign_email_templates: "per-campaign email templates (admin)",
    nomination_catalyst_rallies: "catalyst rally feature",

    // pledges / crypto (boost is faked separately at the Stripe seam) - phase 15
    podcast_pledge_events: "full pledge pipeline out of demo scope",
    podcast_pledge_transactions: "full pledge pipeline out of demo scope",
    podcast_pledge_charge_attempts:
      "pledge idempotency reservations; service-role only and meaningless without a real Stripe leg, which demo mode fakes elsewhere",
    podcast_pledge_consents:
      "append-only affirmed pledge consents; service-role only, and there is no pledge to affirm in demo mode",
    podcast_pledge_communications:
      "durable receipt/outbox rows for pledge email; service-role only, written only by an affirmation or a revocation, both of which are out of demo scope. Gated off by pledge_communications_enabled besides, so demo mode would produce no rows even if a pledge existed",
    nomination_episode_confirmations:
      "the attestation that a nomination's episode shipped; service-role only, written only by the admin confirm-episode route (admin is out of scope by decision), and read only by claim_pledge_for_charge, which cannot succeed while pledge_charging_enabled is false. With no row the pledge lifecycle correctly reports the episode as unconfirmed",
    nomination_pledge_closures:
      "the record that an admin closed pledging for a nomination (R1); service-role only, written only by the admin close route, which is out of scope by the same admin decision. With no row the draft path correctly reports the nomination as open, which is the demo's state regardless since pledge_saving_enabled is false",

    // legacy petitions (frozen to one UUID in prod)
    petitions: "legacy petition system, frozen; campaigns are the active system",
    petition_signatures: "legacy petition system, frozen",
    petition_beneficiaries: "legacy petition system, frozen",
    petition_referrals: "legacy petition system, frozen",
    petition_speakers: "legacy petition system, frozen",

    // social / misc engagement not on the core journey
    topic_shares: "topic share records; not surfaced on the core journey",
    signature_likes: "signature likes; not surfaced on the core journey",
    share_card_templates: "retired HTML share-card templates (public read/render routes only)",
    why_this_matters_config: "admin why-this-matters config",
  } as Record<string, string>,

  // External boundaries and their demo stance.
  boundaries: {
    elasticsearch:
      "IN SCOPE (phase 11): faked at the services/search engine seam (services/search/elasticsearch.ts) - getSearchClient() is null, isElasticsearchAvailable() true, searchPodcasts/searchSpeakers delegate to an in-memory token match over the store (mocks/demo/boundaries/elasticsearch.ts); index writes are no-op success",
    "ops-runner": "fail-closed throw in services/opsRunner/client.ts getConfig()",
    stripe:
      "faked at the getStripe() seam for boost-checkout (confirms at create); pledge/refund/webhook routes still build their own client and stay out of scope",
    "stripe-webhook": "dead in demo; boost confirms at create instead",
    "stripe-embedded-checkout":
      "the in-modal chip-in mounts Stripe's own iframe from a client_secret and cannot be faked; demo boosts go through the hosted guest-page card",
    mux: "video upload out of demo scope",
    llm: "seeding/AI generation out of demo scope (admin surface)",
    "spin-research":
      "IN SCOPE (2026-10-15): the Admin Hub's Spin pairings round runs mocks/demo/boundaries/spinResearch.ts instead of Claude and the production profile lookups (services/spin/generate.ts); the app_configs spin_generated_pool row is seeded empty so parallel lanes take the compare-and-swap path",
    gofundme: "campaign GoFundMe stats fetch out of demo scope",
    resend: "email is a DB-trigger/edge-function concern; no real DB in demo = never fires",
    posthog: "client analytics, not backend; left as-is",
    admin:
      "OUT OF SCOPE by decision (phase 14, 2026-08-04): the /admin dashboard is an internal ops tool, not a demo surface for fans/investors. It is @dlogos.xyz-gated (the demo user is @dlogos-demo.test) and its core tabs (seeding, AI tools, milestone tweets, emails) depend on the LLM / ops-runner / Resend boundaries that are themselves out of scope. Admin rpcs/tables stay ledgered above; unlock later via a @dlogos.xyz demo-admin login + per-tab fixtures only if a demo actually needs it.",
    "browser-auth":
      "IN SCOPE (phase 9): X/Google OAuth + email OTP faked at the frontendAuthService browser-client seam (mocks/demo/boundaries/browserClient.ts) - canned OAuth (no redirect) + OTP theater (any 6-digit code). Deep-login profiles are created by the server deep_login_* handlers against the store; the demo access_token carries identity across the client->server boundary. Wallet/Dynamic web3 login stays out of scope.",
  } as Record<string, string>,

  // Known createClient() call sites that BYPASS the backendAuthService
  // chokepoint (found 2026-08-03). Off the core journey today; any that turn
  // out to fire during demo eyeballing get converted to the factory in that
  // phase. Tracked in docs/tech-debt.md at phase 8.
  knownChokepointBypasses: [
    "legacy/app-router/api/v2/feedbacks/with-attachments/handler.ts",
    "legacy/to-port/api/v2/podcasts/[id]/infographic.ts",
    "legacy/to-port/api/v2/podcasts/[id]/infographic-figma.ts",
    "legacy/to-port/api/v2/podcasts/[id]/infographic-figma-topics.ts",
    "lib/infographic/generator.ts",
    // (topics/recommendations, now app/api/v2/autoseed/handler.ts, was converted to the factory in phase 4)
  ],
};
