// scripts/check-migration-order/run.mjs
//
// Migration timestamp-order guard.
//
// Catches the "two PRs race" problem: PR-A authors a migration with an EARLIER
// timestamp but is merged AFTER PR-B's later-timestamped migration. Once PR-B is
// on the base branch, PR-A's "past" migration would apply out of chronological
// order (supabase db push --include-all applies it anyway), which silently breaks
// any migration that is not truly order-independent.
//
// This script compares the migrations a branch ADDS against the latest timestamp
// already present on the base branches, and fails if a new migration would sort
// before that head. The remedy is always a rename to a later timestamp.
//
// Usage:
//   node scripts/check-migration-order/run.mjs [--remote <name>]
//
// Remote resolution (first match wins):
//   1. --remote <name> CLI flag
//   2. MIGRATION_BASE env var
//   3. origin (default)
//
// The check always validates against BOTH <remote>/main and <remote>/develop
// (whichever exist), so a new migration must sort after the latest migration on
// either branch — safe no matter which one the PR eventually merges into.

import { execFileSync } from "node:child_process";

const MIGRATIONS_DIR = "supabase/migrations";
const TIMESTAMP_RE = /^(\d{14})_.+\.sql$/;
const BASE_BRANCHES = ["main", "develop"];

function git(args) {
  return execFileSync("git", args, { encoding: "utf8" }).trim();
}

function refExists(ref) {
  try {
    git(["rev-parse", "--verify", `${ref}^{commit}`]);
    return true;
  } catch {
    return false;
  }
}

function resolveRemote() {
  const flagIdx = process.argv.indexOf("--remote");
  if (flagIdx !== -1 && process.argv[flagIdx + 1]) return process.argv[flagIdx + 1];
  if (process.env.MIGRATION_BASE) return process.env.MIGRATION_BASE;
  return "origin";
}

function baseName(path) {
  return path.split("/").pop();
}

function parseTimestamp(file) {
  const m = baseName(file).match(TIMESTAMP_RE);
  return m ? m[1] : null;
}

function migrationsAtRef(ref) {
  return git(["ls-tree", "-r", "--name-only", ref, "--", MIGRATIONS_DIR])
    .split("\n")
    .filter(Boolean);
}

function fail(messages) {
  console.error("\n❌ Migration order check FAILED\n");
  for (const line of messages) console.error(line);
  console.error(
    "\nFix: rename the offending migration file(s) so their timestamp sorts " +
      "AFTER the base branches' latest migration, then re-run this check.\n",
  );
  process.exit(1);
}

function main() {
  const remote = resolveRemote();
  const baseRefs = BASE_BRANCHES.map((b) => `${remote}/${b}`);
  const existingRefs = baseRefs.filter(refExists);

  if (existingRefs.length === 0) {
    fail([
      `None of the base refs exist locally: ${baseRefs.join(", ")}.`,
      `In CI, fetch them first (actions/checkout with fetch-depth: 0).`,
      `Locally, fetch them: ${BASE_BRANCHES.map((b) => `git fetch ${remote} ${b}`).join(" && ")}`,
      `(Set MIGRATION_BASE=<your-remote-name> if your remote isn't "origin".)`,
    ]);
  }

  const missing = baseRefs.filter((r) => !existingRefs.includes(r));
  for (const r of missing) {
    console.warn(`⚠️  Base ref ${r} not found locally — skipping it.`);
  }

  // Union of migrations already on the base branches, and the latest timestamp
  // across all of them (the head every new migration must sort after).
  const baseFileSet = new Set();
  for (const ref of existingRefs) {
    for (const f of migrationsAtRef(ref)) baseFileSet.add(baseName(f));
  }
  const baseTimestamps = [...baseFileSet].map(parseTimestamp).filter(Boolean).sort();
  const baseHead = baseTimestamps.length ? baseTimestamps[baseTimestamps.length - 1] : null;

  // Migrations on this branch (HEAD) that are not already on any base branch.
  const headFiles = migrationsAtRef("HEAD").filter((f) => f.endsWith(".sql"));
  const newFiles = headFiles.filter((f) => !baseFileSet.has(baseName(f)));

  if (newFiles.length === 0) {
    console.log(
      `✅ No new migrations vs ${existingRefs.join(", ")}. Nothing to check.`,
    );
    return;
  }

  const errors = [];

  // 1. Malformed filenames.
  for (const f of newFiles.filter((f) => !parseTimestamp(f))) {
    errors.push(`• Malformed migration name (expected <14-digit-timestamp>_name.sql): ${baseName(f)}`);
  }

  const wellFormed = newFiles.filter((f) => parseTimestamp(f));

  // 2. Duplicate timestamps (against base + among the new files).
  const seen = new Map(baseTimestamps.map((ts) => [ts, "base branch"]));
  for (const f of wellFormed) {
    const ts = parseTimestamp(f);
    if (seen.has(ts)) {
      errors.push(`• Duplicate timestamp ${ts}: ${baseName(f)} collides with ${seen.get(ts)}.`);
    } else {
      seen.set(ts, baseName(f));
    }
  }

  // 3. Out-of-order: new migration timestamp must exceed the base head.
  if (baseHead) {
    for (const f of wellFormed) {
      const ts = parseTimestamp(f);
      if (ts <= baseHead) {
        errors.push(
          `• Out of order: ${baseName(f)} (${ts}) is not after the base head ` +
            `migration (${baseHead}). It would apply behind already-merged migrations.`,
        );
      }
    }
  }

  if (errors.length) fail(errors);

  console.log(
    `✅ ${wellFormed.length} new migration(s) all sort after base head ` +
      `(${baseHead ?? "none"}) across ${existingRefs.join(", ")}.`,
  );
}

main();
