/** @type {import('jest').Config} */
module.exports = {
  // Transpile only (tsconfig.jest.json: isolatedModules), so ts-jest no longer type-checks
  // every file (see Memory below); `npm run typecheck` is the type gate. A type-checking
  // ts-jest ran out of memory on one test once a job imported the app's services and db.
  transform: { "^.+\\.tsx?$": ["ts-jest", { tsconfig: "<rootDir>/tsconfig.jest.json" }] },
  testEnvironment: "node",
  // Clears every live endpoint and key before a test runs (test-env.cjs).
  setupFiles: ["<rootDir>/test-env.cjs"],
  // ...and gives every test a database that refuses SQL (src/__tests__/setup/noDatabase.ts).
  setupFilesAfterEnv: ["<rootDir>/src/__tests__/setup/noDatabase.ts"],
  testMatch: ["**/src/__tests__/**/*.test.ts"],
  moduleFileExtensions: ["ts", "tsx", "js", "json"],
  // The app's services and db (`services/**`, `db/**`) import each other through the `@/` alias,
  // the repo root. tsx reads the same mapping from tsconfig.json `paths`; jest needs it spelled out.
  moduleNameMapper: { "^@/(.*)$": "<rootDir>/../$1" },

  // ── Memory ──────────────────────────────────────────────────────────────────
  // This suite OOM'd in CI ("Ineffective mark-compacts near heap limit", exit 134)
  // at ~2 GB after ~23 s, before emitting a single test result. Cause: the service
  // roughly doubled on the campaign-ops branch (96 -> 204 src files, 43 -> 81 test
  // files) and `preset: "ts-jest"` type-checks every file — duplicating the
  // `tsc --noEmit` the same CI job already runs as a separate step. All 81 suites
  // compile into one long-lived process, so the heap only grows.
  //
  // It surfaced at merge time rather than at commit 1 because ci-ops-runner.yml
  // only triggers on pull_request to develop/main. Transpile-only (above) removes the
  // cause; the two settings below stay as the bound.
  //
  // maxWorkers: 2 is required for workerIdleMemoryLimit to do anything — with the
  // runner's 2 cores, jest's default (cpus - 1 = 1) can execute in-band, where
  // there is no worker to recycle. Two workers also split the suites, so neither
  // accumulates the whole run.
  maxWorkers: 2,
  // Restart a worker once it exceeds this after a test file, releasing whatever
  // ts-jest's compiler cache retained. Bounds peak memory instead of raising the
  // ceiling and hoping.
  workerIdleMemoryLimit: "768MB",
};
