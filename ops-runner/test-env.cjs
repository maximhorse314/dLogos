// Tests never reach a real backend. The shell or a sourced env file may export live endpoints and keys
// (a test posted a job to the STAGING ops-runner on 2026-10-16), so every one is cleared before any
// test code runs: the database (a job's `getDb()` would otherwise connect to whatever
// DATABASE_URL_POOLER names), Supabase, Slack, X, the LLMs and every other integration.
// Loaded by jest (`setupFiles`) and by `npm run test:pglite` (`--require`). The PGlite tests set
// DEMO_MODE=1 themselves, so `getDb()` is the in-process PGlite database.
const LIVE = /^(DATABASE_URL|SUPABASE_|NEXT_PUBLIC_SUPABASE_|OPS_RUNNER_URL$|WORKER_API_KEY$|SLACK_|CAMPAIGN_OPS_SLACK_|RESEND_|TWITTER_|X_POSTING_ENABLED$|EFFECTS_|ANTHROPIC_|OPENAI_|GROK_|DEEPSEEK_|GEMINI_|GOOGLE_|APIFY_|ELASTICSEARCH_|AIRTABLE_|LINEAR_|ATTIO_|POSTHOG_|PODCHASER_|STRIPE_|MUX_)/;
for (const name of Object.keys(process.env)) if (LIVE.test(name)) delete process.env[name];
