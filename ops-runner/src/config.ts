function optional(name: string): string | null {
  return process.env[name] ?? null;
}

/** An explicit "true" / "false" switch; anything else (unset included) is null: no override. */
export function parseSwitch(value: string | undefined): boolean | null {
  const v = value?.trim().toLowerCase();
  return v === "true" ? true : v === "false" ? false : null;
}

/**
 * `--run-mode=<mode>` on the command line wins over RUN_MODE: the PM2 index app
 * passes `--run-mode=poll`, and deploy.sh sources env files that may set
 * RUN_MODE=http for the HTTP app.
 */
export function resolveRunMode(argv: string[], env: Record<string, string | undefined>): string {
  const arg = argv.find((a) => a.startsWith("--run-mode="));
  return arg ? arg.slice("--run-mode=".length) : env.RUN_MODE ?? "http";
}

export const config = {
  runMode: resolveRunMode(process.argv, process.env),
  port: Number(process.env.PORT ?? 8080),
  workerApiKey: optional("WORKER_API_KEY"),
  queueConcurrency: Number(process.env.QUEUE_CONCURRENCY ?? 2),
  // Podchaser GraphQL key. Resolves episode -> YouTube video by the episode's own
  // RSS guid. Billing is QUERY POINTS (sum of fields returned), not requests, so the
  // resolver keeps its field list minimal; see services/podchaser.
  podchaserApiKey: optional("PODCHASER_API_KEY"),
  slackWebhookUrl: optional("SLACK_WEBHOOK_URL"),
  // The side effects' EXTERNAL sends (Slack posts, X profile lookups): "true" or "false" wins; unset,
  // they are on only when the database says production (`app_configs.environment`, absent =
  // production). In-app notifications are our own rows and never gated. services/effects/externalSends.ts.
  effectsExternalSends: parseSwitch(process.env.EFFECTS_EXTERNAL_SENDS),
  // Slack bot token (xoxb-...) for the Web API — channel + canvas creation, bot
  // posts, listing workspace members (users:read) to invite everyone. A separate Slack
  // app from the legacy chat:write-only one (that app lacked channels:manage/
  // channels:read, so it couldn't actually create campaign channels — see
  // docs/tech-debt.md). Distinct from slackWebhookUrl (a legacy incoming webhook to
  // one channel).
  slackBotToken: optional("CAMPAIGN_OPS_SLACK_BOT_TOKEN"),
  // Extra Slack user IDs ALWAYS invited to every campaign channel, on top of every real
  // workspace member (services/slack listWorkspaceMemberIds) — for ids that might not
  // resolve via users.list.
  slackCampaignTeamIds: (process.env.SLACK_CAMPAIGN_TEAM_IDS ?? "")
    .split(",")
    .map((id) => id.trim())
    .filter(Boolean),
  // Slack User Group (subteam, id prefix "S") whose default channels get the new
  // campaign channel appended on creation, so the group's members auto-gain access.
  slackCampaignUsergroupId: optional("SLACK_CAMPAIGN_USERGROUP_ID"),
  // Shared team channel (id prefix "C") that gets a short seeding-status notification
  // once a campaign's AI content-seeding leg finishes, on top of the full report already
  // posted to the campaign's own channel. Optional — the notification is skipped
  // entirely when unset.
  slackSeedingChannelId: optional("SLACK_SEEDING_CHANNEL_ID"),
  // Slack user ids @-mentioned on that notification. Unset falls back to the
  // live-verified default roster in campaigns/slack/ids.ts; an explicitly EMPTY
  // value mentions nobody (hence the `?? null` + the caller's `??`, not a plain
  // default here — "" and "unset" must mean different things).
  slackSeedingMentionUserIds: optional("SLACK_SEEDING_MENTION_USER_IDS")
    ?.split(",")
    .map((id) => id.trim())
    .filter(Boolean) ?? null,
  resendApiKey: optional("RESEND_API_KEY"),
  debugResendSync: process.env.DEBUG_RESEND_SYNC === "true",
  anthropicApiKey: optional("ANTHROPIC_API_KEY"),
  openaiApiKey: optional("OPENAI_API_KEY"),
  // Gemini 3.5 Flash Lite + Google Search grounding: the app's default web-people
  // search provider (services/webPeopleSearch/provider.ts, switched 2026-07-22 —
  // ~4x faster and near-free vs Haiku+web-search at current volume). ops-runner's
  // own webPeopleSearch/provider.ts prefers it the same way when this key is set,
  // falling back to the existing Haiku path otherwise (no deploy prerequisite).
  // Also the key for the `google` LLM provider (services/llm/providers/google.ts),
  // which serves seeding prompts whose ai_prompts row picks provider 'google'. One
  // key, two callers — webPeopleSearch pins gemini-3.5-flash-lite for itself.
  geminiApiKey: optional("GEMINI_API_KEY"),
  // Google Agent Platform (the aiplatform API). Wins over GEMINI_API_KEY when set:
  // the AI Studio key ran on prepaid credits and answers 402 once they are gone
  // (the app moved in PR #2258). Same model names, same request body.
  googleAgentPlatformApiKey: optional("GOOGLE_AGENT_PLATFORM_API_KEY"),
  grokApiKey: optional("GROK_API_KEY"),
  grokBaseUrl: process.env.GROK_BASE_URL ?? "https://api.x.ai/v1",
  // DeepSeek is DEFAULT_PROVIDER (constants/providers.ts): any ai_prompts row with a
  // blank provider routes here, so an unset key means those prompts fail with
  // "LLM provider not available: deepseek". Must be set on both droplet env files.
  // OpenAI-compatible, so the base URL carries no /v1 suffix (the SDK appends it).
  deepseekApiKey: optional("DEEPSEEK_API_KEY"),
  deepseekBaseUrl: process.env.DEEPSEEK_BASE_URL ?? "https://api.deepseek.com",
  googleServiceAccountKey: optional("GOOGLE_SERVICE_ACCOUNT_KEY"),
  googleSharedDriveId: optional("GOOGLE_SHARED_DRIVE_ID"),
  // PostHog: an all-access personal API key (Bearer) scoped insight:write +
  // dashboard:write, NOT the public project token. projectId doubles as the
  // :environment_id in the API path (/api/environments/:id/...). Host defaults to US cloud.
  posthogApiKey: optional("POSTHOG_SERVICE_KEY"),
  posthogProjectId: optional("POSTHOG_PROJECT_ID"),
  posthogHost: process.env.POSTHOG_HOST ?? "https://us.posthog.com",
  // Linear: a personal API key (lin_api_...). The @linear/sdk sets the auth header
  // for us — personal keys go in Authorization WITHOUT a Bearer prefix, which the
  // SDK handles, so we never touch the header directly.
  linearApiKey: optional("LINEAR_API_KEY"),
  // Linear webhook signing secret (shown once when the webhook is created in Linear's
  // team/workspace settings) — verifies POST /webhooks/linear requests actually came
  // from Linear. Unset means the webhook route fails closed (503), same fail-closed
  // convention as every other integration client here.
  linearWebhookSecret: optional("LINEAR_WEBHOOK_SECRET"),
  // Podcast index WebSub push (optional; without both, push is off and polling covers everything).
  opsRunnerPublicUrl: optional("OPS_RUNNER_PUBLIC_URL"),
  websubMasterSecret: optional("WEBSUB_MASTER_SECRET"),
  // Podcast index transcription (index process only). Without it, the transcript
  // job uses publisher transcripts and fails audio-only episodes as vendor_unconfigured.
  deepgramApiKey: optional("DEEPGRAM_API_KEY"),
  // Attio: an access token / API key (Bearer). Plain REST at api.attio.com.
  attioApiKey: optional("ATTIO_API_KEY"),
  attioApiUrl: process.env.ATTIO_API_URL ?? "https://api.attio.com",
  // The real dLogos app host — used to build the nomination page URL (/podcasts/{slug})
  // once campaigns/vote resolves the real podcast, replacing the Airtable "dLogos URL"/
  // "Lite URL" field value (lite.dlogos.xyz, a different legacy surface). Defaults to
  // prod; the STAGING droplet env file MUST override this to https://testnet.dlogos.xyz
  // (matches the app's own NEXT_PUBLIC_SITE_URL convention per Vercel environment).
  appBaseUrl: process.env.APP_BASE_URL ?? "https://dlogos.xyz",
  // Airtable: a personal access token (Bearer) + the campaign base id. Plain REST.
  airtableAccessToken: optional("AIRTABLE_ACCESS_TOKEN"),
  airtableBaseId: optional("AIRTABLE_BASE_ID"),
  airtableApiUrl: process.env.AIRTABLE_API_URL ?? "https://api.airtable.com/v0",
  // The campaign candidates table the activation button lives on. Was LITE_CANDIDATES;
  // switched to NOMINATIONS (2026-07-21) — set AIRTABLE_CAMPAIGNS_TABLE on the droplet
  // if it still needs to point elsewhere.
  airtableCampaignsTable: process.env.AIRTABLE_CAMPAIGNS_TABLE ?? "NOMINATIONS",
  // The NOMINATIONS table's stable id (confirmed live via the Airtable meta API,
  // 2026-07-23) — needed for record deep-links (airtable.com/{base}/{table}/{record}),
  // which require the id, not the display name. Set AIRTABLE_CAMPAIGNS_TABLE_ID if the
  // table is ever recreated/copied to a new base.
  airtableCampaignsTableId: process.env.AIRTABLE_CAMPAIGNS_TABLE_ID ?? "tblLEps6xL6KxJk2g",
  // Generous per-request ceiling for a single LLM call. Web-search-backed
  // generations are slow but legitimate; we want the SDK to abort a genuinely
  // stuck request with a real error (fail early) rather than hang. Kept below
  // the browser poll deadline (seedClient DEFAULT_TIMEOUT_MS) so the real error
  // surfaces as a failed job instead of a client-side timeout.
  llmRequestTimeoutMs: Number(process.env.LLM_REQUEST_TIMEOUT_MS ?? 720_000),
  // X (Twitter) OAuth 1.0a user-context credentials for @dlogosxyz — the SAME four
  // secrets the legacy podcast-nomination-votes-notifier Edge Function held (that
  // function was deleted in phase 3b; the values live on as Supabase project
  // secrets and are now set on the droplets too, see deploy.md). NOTE the fourth
  // name differs: the Edge Function read TWITTER_ACCESS_TOKEN_SECRET, this reads
  // TWITTER_ACCESS_SECRET. All four or none — a partial set fails closed inside
  // services/x/client.ts rather than producing a request X will reject.
  twitterApiKey: optional("TWITTER_API_KEY"),
  twitterApiSecret: optional("TWITTER_API_SECRET"),
  twitterAccessToken: optional("TWITTER_ACCESS_TOKEN"),
  twitterAccessSecret: optional("TWITTER_ACCESS_SECRET"),
  // The posting account's numeric user id, used only by the reconcile sweep to
  // read its own timeline. Optional: unset falls back to GET /2/users/me.
  twitterUserId: optional("TWITTER_USER_ID"),
  // The env-level kill switch, on top of the DB one
  // (milestone_tweet_config.x_posting_enabled). DEFAULT FALSE, and deliberately
  // opt-in by exact string: a droplet that has never heard of this variable does
  // not post. Two switches because they answer different questions — the DB one
  // is the admin's, this one is the deploy's.
  xPostingEnabled: process.env.X_POSTING_ENABLED === "true",
};
