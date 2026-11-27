// PM2 process definition for the ops-runner droplet.
// No secrets and no PORT here — those come from the env file (~/ops-runner/env for
// prod, ~/ops-runner-staging/env for staging), sourced by deploy.sh and applied via
// `pm2 ... --update-env`. Fork mode, single instance: the in-memory dedup queue is
// per-process and must never be clustered.
//
// One droplet runs TWO apps from this same file, distinguished only by the env that
// deploy.sh sources before invoking PM2:
//   prod    → OPS_RUNNER_APP_NAME unset → "ops-runner",         PORT=8080
//   staging → OPS_RUNNER_APP_NAME=ops-runner-staging,           PORT=8081
// The name MUST differ per app or `pm2 startOrReload` would treat them as one process.
// Each of those also gets a `<name>-index` app (RUN_MODE=poll): the podcast index
// process (docs/features/podcast-index/architecture.md). deploy.sh restarts both.
const path = require("path");

// This file lives at <clone>/ops-runner/ecosystem.config.cjs.
// cwd is the repo root: the app's code ops-runner runs (services, db, constants, schemas) resolves
// its packages from the root node_modules, which deploy.sh links to ops-runner/node_modules. tsx
// reads the `@/` alias from ops-runner's tsconfig, named explicitly so the root (Next) tsconfig
// never applies (its `target: es5` would change class-field semantics).
const repoRoot = path.resolve(__dirname, "..");

const baseName = process.env.OPS_RUNNER_APP_NAME || "ops-runner";
const common = {
  cwd: repoRoot,
  script: "ops-runner/src/main.ts",
  interpreter: path.join(__dirname, "node_modules/.bin/tsx"),
  interpreter_args: "--tsconfig ops-runner/tsconfig.json",
  instances: 1,
  exec_mode: "fork",
  autorestart: true,
  max_restarts: 10,
};

module.exports = {
  apps: [
    { ...common, name: baseName, restart_delay: 2000, env: { NODE_ENV: "production" } },
    // The podcast index process (spec §7): feed checker + heartbeat, no HTTP.
    // Idles while app_configs.podcast_index_settings is off.
    // kill_timeout: PM2's default 1.6 s would SIGKILL a checker mid-pass; leases
    // (120 s) make that harmless, but a clean stop keeps the logs readable.
    // The mode is an argument, not env: the sourced env file may set RUN_MODE=http.
    { ...common, name: `${baseName}-index`, args: ["--run-mode=poll"], restart_delay: 5000, kill_timeout: 30000, env: { NODE_ENV: "production" } },
  ],
};
