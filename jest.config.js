const nextJest = require("next/jest");

const createJestConfig = nextJest({
  // Provide the path to your Next.js app to load next.config.js and .env files
  dir: "./",
});

// Add any custom config to be passed to Jest
const customJestConfig = {
  setupFilesAfterEnv: ["<rootDir>/jest.setup.js"],
  testEnvironment: "jsdom",
  moduleNameMapper: {
    "^@/(.*)$": "<rootDir>/$1",
  },
  testMatch: [
    "**/__tests__/**/*.test.[jt]s?(x)",
    "**/?(*.)+(spec|test).[jt]s?(x)"
  ],
  // Two entries here exist for the same reason: a SECOND COPY of the suite on disk, whose failures
  // read as the working tree's own.
  //   "<rootDir>/.next-" covers the custom NEXT_DIST_DIR builds (.next-prod-verify etc.): jest
  //   otherwise scans their COMPILED test copies and reports ~56 phantom suites whenever a
  //   verification build exists on disk (bit two reviewers in one phase).
  //   "<rootDir>/.claude/" covers git worktrees under .claude/worktrees, which hold a full copy of
  //   the suite at whatever commit they were cut from. A bare `npx jest` runs both and attributes
  //   the stale copy's failures to HEAD -- that cost a reviewer one wrong baseline reading in P5.
  // develop's PR #1935 adds the same .claude pattern, so this unions cleanly at merge.
  testPathIgnorePatterns: [
    "<rootDir>/.next/",
    "<rootDir>/.next-",
    "<rootDir>/.claude/",
    "<rootDir>/node_modules/",
    // legacy/pages-router (the retired Pages code) and legacy/to-port (the admin and prototypes
    // waiting to be ported), with their tests: kept, never built or run (docs/playbooks/page.md §17).
    "<rootDir>/legacy/",
    "<rootDir>/ops-runner/",
    // worker/ is its own npm project (own package.json + jest); run its suites from inside it.
    "<rootDir>/worker/",
  ],
  collectCoverageFrom: [
    "components/**/*.{js,jsx,ts,tsx}",
    "hooks/**/*.{js,jsx,ts,tsx}",
    "app/api/**/*.{js,jsx,ts,tsx}",
    "!**/*.d.ts",
    "!**/node_modules/**",
  ],
  coverageThreshold: {
    global: {
      branches: 70,
      functions: 70,
      lines: 70,
      statements: 70,
    },
  },
};

// createJestConfig is exported this way to ensure that next/jest can load the Next.js config which is async
module.exports = createJestConfig(customJestConfig);
