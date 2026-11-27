// Tests never reach a real backend (ops-runner, Slack, Resend): the shell or .env.local may export live endpoints and keys
// (OPS_RUNNER_URL pointed at the staging ops-runner on 2026-10-16 and a test posted a job there).
// Loaded first by `npm run test:pglite` (and mirrored at the top of jest.setup.js).
for (const name of ["OPS_RUNNER_URL", "WORKER_API_KEY", "SLACK_FEEDBACK_WEBHOOK", "NEXT_PUBLIC_SLACK_FEEDBACK_WEBHOOK", "NEXT_PUBLIC_SLACK_START_PETITION_WEBHOOK", "SLACK_BOT_TOKEN", "RESEND_API_KEY"]) delete process.env[name];
