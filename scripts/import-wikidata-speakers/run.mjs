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
    else {
      console.error(`ERROR: unknown argument "${arg}"`);
      process.exit(1);
    }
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
  const firstName = (typeof sourceRow.name_first === "string" ? sourceRow.name_first.trim() : "") || null;
  const lastName = (typeof sourceRow.name_last === "string" ? sourceRow.name_last.trim() : "") || null;
  return {
    x_handle: normalizedHandle,
    first_name: firstName,
    last_name: lastName,
    bio: sourceRow.bio_short || null,
    image_url: sourceRow.image_url || null,
    social_links: buildSocialLinks(sourceRow),
    wikidata_metadata: sourceRow,
    profile_type: "reserved",
    node_type: "kol",
  };
}

// --- DB operations ---

const DB_CHUNK = 500;

function chunk(array, size) {
  const out = [];
  for (let i = 0; i < array.length; i += size) out.push(array.slice(i, i + size));
  return out;
}

// Returns a Set of normalized handles that already exist in profiles.
// Checks both canonical (@handle) and bare (handle) forms because profiles
// has known drift between the two formats.
async function findExistingHandles(supabase, normalizedHandles) {
  const existing = new Set();
  for (const group of chunk(normalizedHandles, DB_CHUNK / 2)) {
    const canonical = group; // already @-prefixed
    const bare = group.map((h) => h.replace(/^@/, ""));
    const { data, error } = await supabase
      .from("profiles")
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
      .from("profiles")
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

// --- Main ---
async function main() {
  const args = parseArgs(process.argv);
  const stats = makeStats();
  const filePath = resolve(process.cwd(), args.file);

  if (!existsSync(filePath)) {
    console.error(`ERROR: file not found: ${filePath}`);
    process.exit(1);
  }

  console.log(`Reading: ${filePath}`);
  console.log(`Mode: ${args.dryRun ? "DRY RUN" : "LIVE"}${args.limit ? ` (limit=${args.limit})` : ""}`);

  const stream = createReadStream(filePath, { encoding: "utf8" });
  const rl = createInterface({ input: stream, crlfDelay: Infinity });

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

  const supabase = makeSupabaseClient();
  const candidateHandles = [...candidates.keys()];

  console.log(`Querying DB for ${candidateHandles.length} existing handles...`);
  const existing = await findExistingHandles(supabase, candidateHandles);
  console.log(`  Found ${existing.size} already in profiles, will skip`);

  const toInsert = [];
  for (const [handle, { row }] of candidates) {
    if (existing.has(handle)) {
      stats.db_dupes += 1;
      continue;
    }
    try {
      toInsert.push(buildReservedProfileRow(row, handle));
    } catch (err) {
      stats.errors.push({ stage: "build_row", x_handle: handle, message: err.message });
    }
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

  await writeReport({ stats, insertedRows, dryRun: args.dryRun });

  console.log("\n--- Final Stats ---");
  console.log(JSON.stringify(stats, null, 2));
}

main().catch((err) => {
  console.error("FATAL:", err);
  process.exit(1);
});
