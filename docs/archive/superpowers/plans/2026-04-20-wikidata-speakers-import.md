# Wikidata Speakers Import Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Import ~21,570 Wikidata-sourced speakers (those with a non-null `twitter_handle`) into the `reserved_profiles` table and surface them in the Elasticsearch `speakers_active` alias.

**Architecture:** One additive Supabase migration adds `social_links jsonb` and `wikidata_metadata jsonb` columns to `reserved_profiles`. A single ESM Node script (`scripts/import-wikidata-speakers/run.mjs`) — modeled on `scripts/search-sync/run.mjs` — stream-parses the JSONL, normalizes/dedupes by `x_handle`, batch-inserts via the service-role Supabase client, and writes a JSON+CSV report. After CI applies the migration to prod, we run the script, then trigger the existing `npm run search:sync:speakers` to populate Elasticsearch.

**Tech Stack:** Node 18+ ESM, `@supabase/supabase-js` (service-role), Postgres (Supabase), Elasticsearch (existing sync infra). Uses the same hand-rolled `loadEnvFile` pattern as `scripts/search-sync/run.mjs` — no new deps.

**Spec:** [docs/superpowers/specs/2026-04-20-wikidata-speakers-import-design.md](../specs/2026-04-20-wikidata-speakers-import-design.md)

---

## File Structure

| File | Purpose |
|---|---|
| `supabase/migrations/20260420120000_add_social_links_and_wikidata_metadata_to_reserved_profiles.sql` | NEW — adds two jsonb columns + expression index |
| `scripts/import-wikidata-speakers/run.mjs` | NEW — main import script (single file, all logic) |
| `package.json` | MODIFY — add `import:wikidata-speakers` npm script |
| `.gitignore` | MODIFY — ignore `.tmp_*.jsonl` and `imports/` |
| `imports/` | NEW (gitignored) — output reports land here |

The script lives in one file to match the established pattern (`scripts/search-sync/run.mjs` is also single-file). Internal sections: arg parsing → env loading → transform helpers → pipeline → main.

---

## Task 1: Migration — add `social_links` and `wikidata_metadata` columns

**Files:**
- Create: `supabase/migrations/20260420120000_add_social_links_and_wikidata_metadata_to_reserved_profiles.sql`

- [ ] **Step 1: Create the migration file**

Path: `supabase/migrations/20260420120000_add_social_links_and_wikidata_metadata_to_reserved_profiles.sql`

```sql
-- Add social_links and wikidata_metadata to reserved_profiles
-- social_links: array of {name, url} matching the podcasts.social_links convention.
-- wikidata_metadata: nullable jsonb dump of the source row from the Wikidata import,
--   preserves wikidata_id, gender, nationality, birth_year, sitelinks_count,
--   occupations_raw, source, scraped_at for future use.

ALTER TABLE reserved_profiles
  ADD COLUMN IF NOT EXISTS social_links jsonb NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS wikidata_metadata jsonb;

CREATE INDEX IF NOT EXISTS idx_reserved_profiles_wikidata_id
  ON reserved_profiles ((wikidata_metadata->>'wikidata_id'))
  WHERE wikidata_metadata IS NOT NULL;
```

- [ ] **Step 2: Sanity-check the SQL is well-formed**

Run: `head -30 supabase/migrations/20260420120000_add_social_links_and_wikidata_metadata_to_reserved_profiles.sql`
Expected: prints the file with the `ALTER TABLE` and `CREATE INDEX` blocks.

(Do NOT run the migration locally. Per CLAUDE.md memory, migrations go through CI/CD on push to `main`.)

- [ ] **Step 3: Commit the migration**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/feature-wikidata-speakers-import
git add supabase/migrations/20260420120000_add_social_links_and_wikidata_metadata_to_reserved_profiles.sql
git commit -m "feat(reserved_profiles): add social_links and wikidata_metadata columns"
```

---

## Task 2: Scaffold the import script — CLI args, env, file streaming, stats

**Files:**
- Create: `scripts/import-wikidata-speakers/run.mjs`

- [ ] **Step 1: Create the directory and skeleton file**

```bash
mkdir -p scripts/import-wikidata-speakers
```

Path: `scripts/import-wikidata-speakers/run.mjs`

```javascript
#!/usr/bin/env node
import { createReadStream, existsSync, readFileSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { createInterface } from "node:readline";
import { dirname, resolve, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createClient } from "@supabase/supabase-js";

const __dirname = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(__dirname, "..", "..");

// --- Env loading (matches scripts/search-sync/run.mjs pattern) ---
function loadEnvFile(filePath) {
  if (!existsSync(filePath)) return;
  const contents = readFileSync(filePath, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) continue;
    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) continue;
    let value = rawValue.trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    process.env[key] = value;
  }
}
loadEnvFile(join(REPO_ROOT, ".env"));
loadEnvFile(join(REPO_ROOT, ".env.local"));

// --- CLI args ---
function parseArgs(argv) {
  const args = { file: null, dryRun: false, limit: null };
  for (const arg of argv.slice(2)) {
    if (arg.startsWith("--file=")) args.file = arg.slice("--file=".length);
    else if (arg === "--dry-run") args.dryRun = true;
    else if (arg.startsWith("--limit=")) args.limit = Number.parseInt(arg.slice("--limit=".length), 10);
  }
  if (!args.file) {
    console.error("ERROR: --file=<path> is required");
    process.exit(1);
  }
  if (args.limit !== null && (Number.isNaN(args.limit) || args.limit <= 0)) {
    console.error("ERROR: --limit must be a positive integer");
    process.exit(1);
  }
  return args;
}

// --- Supabase client (service role) ---
function makeSupabaseClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.error("ERROR: NEXT_PUBLIC_SUPABASE_URL (or SUPABASE_URL) and SUPABASE_SERVICE_ROLE_KEY must be set");
    process.exit(1);
  }
  return createClient(url, key, { auth: { persistSession: false } });
}

// --- Stats ---
function makeStats() {
  return {
    total_parsed: 0,
    filtered_no_twitter: 0,
    filtered_invalid_handle: 0,
    in_file_dupes: 0,
    db_dupes: 0,
    inserted: 0,
    errors: [],
  };
}

// --- Main ---
async function main() {
  const args = parseArgs(process.argv);
  const stats = makeStats();
  const filePath = resolve(process.cwd(), args.file);
  console.log(`Reading: ${filePath}`);
  console.log(`Mode: ${args.dryRun ? "DRY RUN" : "LIVE"}${args.limit ? ` (limit=${args.limit})` : ""}`);

  const stream = createReadStream(filePath, { encoding: "utf8" });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });

  for await (const line of rl) {
    if (!line.trim()) continue;
    stats.total_parsed += 1;
    if (args.limit !== null && stats.total_parsed > args.limit) break;
  }

  console.log("\n--- Stats ---");
  console.log(JSON.stringify(stats, null, 2));
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
```

- [ ] **Step 2: Smoke test the skeleton with a tiny synthetic input**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/feature-wikidata-speakers-import
printf '{"wikidata_id":"Q1","twitter_handle":"foo"}\n{"wikidata_id":"Q2","twitter_handle":null}\n' > /tmp/wikidata-smoke.jsonl
node scripts/import-wikidata-speakers/run.mjs --file=/tmp/wikidata-smoke.jsonl --dry-run
```

Expected output ends with:
```
--- Stats ---
{
  "total_parsed": 2,
  "filtered_no_twitter": 0,
  "filtered_invalid_handle": 0,
  "in_file_dupes": 0,
  "db_dupes": 0,
  "inserted": 0,
  "errors": []
}
```

(All zeros except `total_parsed: 2` — the filter logic isn't implemented yet.)

- [ ] **Step 3: Commit**

```bash
git add scripts/import-wikidata-speakers/run.mjs
git commit -m "feat(scripts): scaffold wikidata speakers import (CLI + stream + stats)"
```

---

## Task 3: Add transform helpers (handle normalization, social links, row builder)

**Files:**
- Modify: `scripts/import-wikidata-speakers/run.mjs`

- [ ] **Step 1: Add transform helpers above `main()`**

Insert this block immediately after the `// --- Stats ---` section and before `// --- Main ---`:

```javascript
// --- Transform helpers ---

// Mirrors utils/utils.ts:formatTwitterHandle — lowercase, @-prefixed, null if empty.
export function normalizeHandle(handle) {
  if (!handle || typeof handle !== "string") return null;
  const trimmed = handle.trim();
  if (trimmed === "") return null;
  return trimmed.startsWith("@") ? trimmed.toLowerCase() : `@${trimmed.toLowerCase()}`;
}

// Returns a plain handle (no @) for use in URL slots.
function bareHandle(handle) {
  if (!handle || typeof handle !== "string") return null;
  const trimmed = handle.trim().replace(/^@+/, "");
  return trimmed === "" ? null : trimmed;
}

export function buildSocialLinks(row) {
  const links = [];

  const ig = bareHandle(row.instagram_handle);
  if (ig) links.push({ name: "Instagram", url: `https://instagram.com/${ig}` });

  const yt = row.youtube_channel && String(row.youtube_channel).trim();
  if (yt) {
    let url;
    if (/^UC[A-Za-z0-9_-]{22}$/.test(yt)) url = `https://youtube.com/channel/${yt}`;
    else if (yt.startsWith("@")) url = `https://youtube.com/${yt}`;
    else url = `https://youtube.com/@${yt}`;
    links.push({ name: "YouTube", url });
  }

  const tt = bareHandle(row.tiktok_handle);
  if (tt) links.push({ name: "TikTok", url: `https://tiktok.com/@${tt}` });

  const li = row.linkedin_id && String(row.linkedin_id).trim();
  if (li) links.push({ name: "LinkedIn", url: `https://linkedin.com/in/${li}` });

  const web = row.website_url && String(row.website_url).trim();
  if (web && /^https?:\/\//i.test(web)) links.push({ name: "Website", url: web });

  return links;
}

export function buildReservedProfileRow(sourceRow, normalizedHandle) {
  const firstName = (sourceRow.name_first || "").trim() || null;
  const lastName = (sourceRow.name_last || "").trim() || null;
  return {
    x_handle: normalizedHandle,
    first_name: firstName,
    last_name: lastName,
    bio: sourceRow.bio_short || null,
    image_url: sourceRow.image_url || null,
    social_links: buildSocialLinks(sourceRow),
    wikidata_metadata: sourceRow,
  };
}
```

- [ ] **Step 2: Wire filtering and in-file dedup into the streaming loop**

Replace the existing `for await (const line of rl)` block in `main()` with:

```javascript
  // Map: x_handle (normalized) → { row: sourceRow, sitelinks: number }
  const candidates = new Map();

  for await (const line of rl) {
    if (!line.trim()) continue;
    stats.total_parsed += 1;
    if (args.limit !== null && stats.total_parsed > args.limit) {
      stats.total_parsed -= 1; // don't count the one we won't process
      break;
    }

    let row;
    try {
      row = JSON.parse(line);
    } catch (err) {
      stats.errors.push({ stage: "parse", line_index: stats.total_parsed, message: err.message });
      continue;
    }

    if (row.twitter_handle === null || row.twitter_handle === undefined || row.twitter_handle === "") {
      stats.filtered_no_twitter += 1;
      continue;
    }

    const normalized = normalizeHandle(row.twitter_handle);
    if (!normalized) {
      stats.filtered_invalid_handle += 1;
      continue;
    }

    const sitelinks = typeof row.sitelinks_count === "number" ? row.sitelinks_count : 0;
    const existing = candidates.get(normalized);
    if (existing) {
      stats.in_file_dupes += 1;
      if (sitelinks > existing.sitelinks) {
        candidates.set(normalized, { row, sitelinks });
      }
      // else keep existing (first-seen tie-breaker)
      continue;
    }
    candidates.set(normalized, { row, sitelinks });
  }

  console.log(`Parsed ${stats.total_parsed} rows, ${candidates.size} unique candidates after in-file dedup`);
```

- [ ] **Step 3: Smoke test transforms with a synthetic file containing dupes and edge cases**

```bash
cat > /tmp/wikidata-transforms.jsonl <<'EOF'
{"wikidata_id":"Q1","name_first":"Alice","name_last":"Test","bio_short":"Test bio","image_url":"https://example.com/a.jpg","twitter_handle":"alicehandle","instagram_handle":"alice_ig","youtube_channel":"UCabcdefghijklmnopqrstuv","tiktok_handle":"@alicett","linkedin_id":"alice-test","website_url":"https://alice.example","sitelinks_count":50}
{"wikidata_id":"Q2","name_first":"Bob","name_last":"Foo","twitter_handle":"@AliceHandle","sitelinks_count":100}
{"wikidata_id":"Q3","name_first":"Carol","name_last":null,"twitter_handle":null}
{"wikidata_id":"Q4","name_first":"Dave","twitter_handle":"   "}
{"wikidata_id":"Q5","name_first":"Eve","twitter_handle":"evehandle","website_url":"not-a-url"}
EOF
node scripts/import-wikidata-speakers/run.mjs --file=/tmp/wikidata-transforms.jsonl --dry-run
```

Expected stats:
- `total_parsed: 5`
- `filtered_no_twitter: 1` (Carol)
- `filtered_invalid_handle: 1` (Dave's whitespace)
- `in_file_dupes: 1` (Q2 collides with Q1, Q2 wins because sitelinks 100 > 50)
- `inserted: 0` (still dry-run, no DB step yet)
- "Parsed 5 rows, 2 unique candidates after in-file dedup"

- [ ] **Step 4: Commit**

```bash
git add scripts/import-wikidata-speakers/run.mjs
git commit -m "feat(scripts): add transform helpers + in-file dedup to wikidata import"
```

---

## Task 4: Add DB dedup + batched insert

**Files:**
- Modify: `scripts/import-wikidata-speakers/run.mjs`

- [ ] **Step 1: Add the DB dedup + batched insert helpers**

Insert this block after the transform helpers and before `// --- Main ---`:

```javascript
// --- DB operations ---

const DB_CHUNK = 500;

function chunk(array, size) {
  const out = [];
  for (let i = 0; i < array.length; i += size) out.push(array.slice(i, i + size));
  return out;
}

// Returns a Set of normalized handles that already exist in reserved_profiles.
// Checks both canonical (@handle) and bare (handle) forms because reserved_profiles
// has known drift between the two formats.
async function findExistingHandles(supabase, normalizedHandles) {
  const existing = new Set();
  for (const group of chunk(normalizedHandles, DB_CHUNK / 2)) {
    const canonical = group; // already @-prefixed
    const bare = group.map((h) => h.replace(/^@/, ""));
    const { data, error } = await supabase
      .from("reserved_profiles")
      .select("x_handle")
      .in("x_handle", [...canonical, ...bare]);
    if (error) {
      throw new Error(`DB dedup query failed: ${error.message}`);
    }
    for (const row of data ?? []) {
      const normalized = row.x_handle?.startsWith("@")
        ? row.x_handle.toLowerCase()
        : `@${(row.x_handle ?? "").toLowerCase()}`;
      existing.add(normalized);
    }
  }
  return existing;
}

async function insertBatches(supabase, rows) {
  const inserted = [];
  const errors = [];
  for (const [batchIdx, batch] of chunk(rows, DB_CHUNK).entries()) {
    const { data, error } = await supabase
      .from("reserved_profiles")
      .insert(batch)
      .select("id, x_handle, first_name, last_name, image_url, wikidata_metadata");
    if (error) {
      errors.push({ stage: "insert", batch_index: batchIdx, batch_size: batch.length, message: error.message });
      continue;
    }
    inserted.push(...(data ?? []));
  }
  return { inserted, errors };
}
```

- [ ] **Step 2: Wire DB dedup + insert into `main()` after the streaming loop**

Append after the `console.log(\`Parsed ...\`)` line:

```javascript
  const supabase = makeSupabaseClient();
  const candidateHandles = [...candidates.keys()];

  console.log(`Querying DB for ${candidateHandles.length} existing handles...`);
  const existing = await findExistingHandles(supabase, candidateHandles);
  console.log(`  Found ${existing.size} already in reserved_profiles, will skip`);

  const toInsert = [];
  for (const [handle, { row }] of candidates) {
    if (existing.has(handle)) {
      stats.db_dupes += 1;
      continue;
    }
    toInsert.push(buildReservedProfileRow(row, handle));
  }
  console.log(`  ${toInsert.length} rows to insert`);

  let insertedRows = [];
  if (args.dryRun) {
    console.log("DRY RUN — skipping insert");
    stats.inserted = toInsert.length;
    insertedRows = toInsert.map((r) => ({
      id: null,
      x_handle: r.x_handle,
      first_name: r.first_name,
      last_name: r.last_name,
      image_url: r.image_url,
      wikidata_metadata: r.wikidata_metadata,
    }));
  } else {
    const { inserted, errors } = await insertBatches(supabase, toInsert);
    stats.inserted = inserted.length;
    stats.errors.push(...errors);
    insertedRows = inserted;
  }
```

- [ ] **Step 3: Smoke test that DB dedup runs (against prod DB, dry-run) with the synthetic file**

This requires `.env.local` with `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` already populated (already exists in the repo per the README).

```bash
node scripts/import-wikidata-speakers/run.mjs --file=/tmp/wikidata-transforms.jsonl --dry-run
```

Expected output includes lines like:
```
Querying DB for 2 existing handles...
  Found 0 already in reserved_profiles, will skip
  2 rows to insert
DRY RUN — skipping insert
```
And final stats show `inserted: 2`, `db_dupes: 0` (assuming `@alicehandle` and `@evehandle` aren't in the DB).

- [ ] **Step 4: Commit**

```bash
git add scripts/import-wikidata-speakers/run.mjs
git commit -m "feat(scripts): add DB dedup and batched insert to wikidata import"
```

---

## Task 5: Add report writer

**Files:**
- Modify: `scripts/import-wikidata-speakers/run.mjs`

- [ ] **Step 1: Add the report writer helper above `main()`**

```javascript
// --- Report ---

function csvEscape(v) {
  if (v === null || v === undefined) return "";
  const s = String(v);
  if (s.includes(",") || s.includes("\"") || s.includes("\n")) {
    return `"${s.replace(/"/g, "\"\"")}"`;
  }
  return s;
}

async function writeReport({ stats, insertedRows, dryRun }) {
  const ts = new Date().toISOString().replace(/[:.]/g, "-");
  const dir = resolve(REPO_ROOT, "imports");
  await mkdir(dir, { recursive: true });
  const base = `wikidata-speakers-${dryRun ? "dryrun-" : ""}${ts}`;

  const jsonPath = resolve(dir, `${base}.json`);
  await writeFile(
    jsonPath,
    JSON.stringify({ stats, mode: dryRun ? "dry-run" : "live", count: insertedRows.length }, null, 2),
    "utf8",
  );

  const csvPath = resolve(dir, `${base}.csv`);
  const header = "x_handle,full_name,wikidata_id,image_url\n";
  const body = insertedRows
    .map((r) => {
      const fullName = [r.first_name, r.last_name].filter(Boolean).join(" ");
      const qid = r.wikidata_metadata?.wikidata_id ?? "";
      return [csvEscape(r.x_handle), csvEscape(fullName), csvEscape(qid), csvEscape(r.image_url)].join(",");
    })
    .join("\n");
  await writeFile(csvPath, header + body + (body ? "\n" : ""), "utf8");

  console.log(`\nReport written: ${jsonPath}`);
  console.log(`              : ${csvPath}`);
}
```

- [ ] **Step 2: Call the report writer at the end of `main()`**

Append before the closing `}` of `main()`:

```javascript
  await writeReport({ stats, insertedRows, dryRun: args.dryRun });

  console.log("\n--- Final Stats ---");
  console.log(JSON.stringify(stats, null, 2));
```

(Remove the old `console.log("\n--- Stats ---")` block that was in `main()` from Task 2 — the new one supersedes it.)

- [ ] **Step 3: Smoke test report output**

```bash
node scripts/import-wikidata-speakers/run.mjs --file=/tmp/wikidata-transforms.jsonl --dry-run
ls -la imports/
cat imports/wikidata-speakers-dryrun-*.csv | tail -5
```

Expected: `imports/` contains the dryrun JSON + CSV; CSV has header plus 2 data rows for `@alicehandle` and `@evehandle`.

- [ ] **Step 4: Commit**

```bash
git add scripts/import-wikidata-speakers/run.mjs
git commit -m "feat(scripts): write JSON+CSV report from wikidata import"
```

---

## Task 6: Wire up npm script + .gitignore + cleanup

**Files:**
- Modify: `package.json`
- Modify: `.gitignore`

- [ ] **Step 1: Add the npm script**

Open `package.json`. In the `"scripts"` block, immediately after the `"search:sync:validate"` line, add:

```json
    "import:wikidata-speakers": "node scripts/import-wikidata-speakers/run.mjs",
```

(Make sure to keep the trailing comma logic correct.)

- [ ] **Step 2: Update `.gitignore`**

Open `.gitignore` and append:

```
# Wikidata speakers import — temp source file + per-run reports
.tmp_*.jsonl
/imports/
```

- [ ] **Step 3: Verify the npm script works**

```bash
npm run import:wikidata-speakers -- --file=/tmp/wikidata-transforms.jsonl --dry-run
```

Expected: same output as the previous direct-node run. New report appears in `imports/`.

- [ ] **Step 4: Verify gitignore is effective**

```bash
git status --short
```

Expected: `package.json` and `.gitignore` show as modified; no `imports/` or `.tmp_*` files appear.

- [ ] **Step 5: Commit**

```bash
git add package.json .gitignore
git commit -m "chore(scripts): wire up import:wikidata-speakers npm script + gitignore"
```

---

## Task 7: Full dry-run on the real 148k file

**Files:** none modified.

- [ ] **Step 1: Confirm the source file is in the repo (gitignored)**

Tell the user (or do yourself if permitted):

```bash
mv ~/Downloads/speakers_wikidata.jsonl /Users/ankit/code/dLogos/.claude/worktrees/feature-wikidata-speakers-import/.tmp_speakers_wikidata.jsonl
```

If `mv` fails due to macOS TCC permissions, ask the user to run it. The file MUST be inside the worktree before this task can proceed.

- [ ] **Step 2: Run a small dry-run to confirm the script handles real data shape**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/feature-wikidata-speakers-import
npm run import:wikidata-speakers -- --file=./.tmp_speakers_wikidata.jsonl --dry-run --limit=500
```

Expected:
- `total_parsed`: 500
- `filtered_no_twitter`: ~430-490 (most Wikidata speakers lack twitter)
- `filtered_invalid_handle`: small (a handful at most)
- `in_file_dupes`: small (0-5)
- DB dedup query runs successfully (no errors)
- `inserted` matches the count of unique handles minus `db_dupes`
- Report files written to `imports/`

If `filtered_no_twitter` is ~0, something is wrong with the filter — investigate. If errors appear, investigate before continuing.

- [ ] **Step 3: Run the full file dry-run**

```bash
npm run import:wikidata-speakers -- --file=./.tmp_speakers_wikidata.jsonl --dry-run
```

Expected (rough):
- `total_parsed`: ~148000
- `filtered_no_twitter`: ~126000
- After filter+dedup: ~21500 candidates
- DB dedup: small number (depends on what's already in `reserved_profiles`)
- `inserted`: ~21500 minus `db_dupes`
- Runtime: ~2–3 minutes (mostly the DB dedup queries)

Spot-check the CSV: `head imports/wikidata-speakers-dryrun-*.csv` — should show recognizable speakers with x_handles.

---

## Task 8: Push branch, open PR, merge migration to main

**Files:** none.

- [ ] **Step 1: Push the branch**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/feature-wikidata-speakers-import
git push -u origin feature/wikidata-speakers-import
```

- [ ] **Step 2: Open the PR with the gh CLI**

```bash
gh pr create --base main --title "feat: import Wikidata speakers into reserved_profiles" --body "$(cat <<'EOF'
## Summary

- Add `social_links` (jsonb, default `[]`) and `wikidata_metadata` (jsonb, nullable) columns to `reserved_profiles`.
- Add `scripts/import-wikidata-speakers/run.mjs` to bulk-import ~21.5k Wikidata speakers (those with a non-null `twitter_handle`) into `reserved_profiles`, deduping on `x_handle`.
- Wire `npm run import:wikidata-speakers` and gitignore the temp source file + per-run reports.

After merge, run the import script against prod and trigger an Elasticsearch sync to surface new speakers.

Spec: `docs/superpowers/specs/2026-04-20-wikidata-speakers-import-design.md`
Plan: `docs/superpowers/plans/2026-04-20-wikidata-speakers-import.md`

## Test plan

- [x] Dry-run on synthetic input — filters, dedup, and report output verified
- [x] Dry-run on full 148k JSONL — stats look correct (~21.5k inserts expected)
- [ ] After merge: CI applies migration via `supabase db push`
- [ ] Run live import against prod
- [ ] Run `npm run search:sync:speakers` and spot-check 5 inserted handles in the search UI

🤖 Generated with [Claude Code](https://claude.com/claude-code)
EOF
)"
```

- [ ] **Step 3: Confirm PR opened, wait for review/merge**

PAUSE HERE. The user must merge the PR (or approve direct merge to main) before the next task. Once merged, CI will apply the migration to production.

---

## Task 9: Live import + Elasticsearch sync + verification

**Files:** none modified. This task is operational.

- [ ] **Step 1: Confirm the migration applied on prod**

After CI runs, check via Supabase MCP or SQL editor:

```sql
SELECT column_name, data_type, column_default
FROM information_schema.columns
WHERE table_name = 'reserved_profiles'
  AND column_name IN ('social_links', 'wikidata_metadata');
```

Expected: two rows returned. `social_links` has default `'[]'::jsonb`, `wikidata_metadata` is nullable jsonb.

If the migration hasn't applied, do not proceed — investigate CI logs.

- [ ] **Step 2: Capture pre-import baseline**

```sql
SELECT count(*) AS total FROM reserved_profiles;
SELECT count(*) AS wikidata_already FROM reserved_profiles WHERE wikidata_metadata IS NOT NULL;
```

Note both numbers — used for verification later.

- [ ] **Step 3: Run the live import**

```bash
cd /Users/ankit/code/dLogos/.claude/worktrees/feature-wikidata-speakers-import
npm run import:wikidata-speakers -- --file=./.tmp_speakers_wikidata.jsonl
```

Expected runtime: 2–3 minutes. Final stats should show `inserted: ~21500` (minus `db_dupes`). Report written to `imports/wikidata-speakers-<ISO>.{json,csv}`.

If `errors[]` is non-empty, inspect each — likely a row with a malformed handle that slipped past validation, or a transient network blip on a single batch.

- [ ] **Step 4: Verify the insert count matches**

```sql
SELECT count(*) AS now_total FROM reserved_profiles;
SELECT count(*) AS wikidata_now FROM reserved_profiles WHERE wikidata_metadata IS NOT NULL;
SELECT count(*) AS source_wikidata FROM reserved_profiles WHERE wikidata_metadata->>'source' = 'wikidata';
```

`now_total - baseline_total` MUST equal the `inserted` count from the report. `wikidata_now - wikidata_already` MUST equal `inserted` as well. Both `wikidata_now` and `source_wikidata` should match (since the source field is always `'wikidata'` for these rows).

- [ ] **Step 5: Trigger Elasticsearch speakers sync**

```bash
npm run search:sync:speakers
```

This runs `node scripts/search-sync/run.mjs smart speakers`, which queries `reserved_profiles` for rows with `updated_at > last_sync_time` and bulk-indexes them into the `speakers_active` alias.

Expected: log shows ~21500 documents indexed.

- [ ] **Step 6: Spot-check Elasticsearch by name search**

Pick 5 high-`sitelinks_count` speakers from `imports/wikidata-speakers-*.csv` (e.g., `head -20`). For each, hit the existing search API:

```bash
curl 'http://localhost:3000/api/v2/search/web-people?q=<name>'
```

(or use the deployed URL). Each speaker should appear in results with their image and bio.

- [ ] **Step 7: Clean up**

Delete the temp file:

```bash
rm /Users/ankit/code/dLogos/.claude/worktrees/feature-wikidata-speakers-import/.tmp_speakers_wikidata.jsonl
```

Reports under `imports/` stay (gitignored, useful for history).

---

## Rollback (if needed)

If the live import goes wrong (wrong field mapping discovered, etc.), purge the rows:

```sql
DELETE FROM reserved_profiles
WHERE wikidata_metadata->>'source' = 'wikidata'
  AND created_at >= '<ISO_TIMESTAMP_FROM_REPORT>';
```

Then re-sync ES:

```bash
npm run search:sync:speakers
```

The schema columns (`social_links`, `wikidata_metadata`) are safe to leave in place — they don't break anything and can be reused.

---

## Notes / risks

- **Existing SEO trigger** (`trigger_speaker_seo_image_for_reserved_profiles`) only fires when `x_follower_count > 10000`. Since we don't populate follower count for Wikidata rows, no SEO images will be generated — intentional.
- **`reserved_profiles.x_handle` drift:** The DB dedup query checks both `@handle` and bare `handle` formats to handle drift between the canonical (`utils/profileResolver.ts` writes `@handle`) and bare (some legacy paths) forms.
- **Wikimedia image URLs:** Stored verbatim with the `?width=300` query param. The existing `/api/v2/image-proxy` handles serving them.
- **Re-runnability:** If the import is interrupted partway through, re-running it is safe — the DB dedup will skip already-inserted rows. The expression index on `wikidata_metadata->>'wikidata_id'` helps if a future re-import wants to update existing rows by QID.
