#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { Client as ElasticsearchClient } from "@elastic/elasticsearch";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { SEARCH_SYNC_MODE_KEY, SyncStopped, allowsFull, allowsRun, parseSyncMode } from "./switch.mjs";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, "../..");

loadEnvFile(path.join(repoRoot, ".env"));
loadEnvFile(path.join(repoRoot, ".env.local"));

const PODCAST_SYNC_KEY = "elasticsearch_last_sync_podcasts";
const PODCAST_SYNC_LEGACY_KEY = "elasticsearch_last_sync";
const SPEAKER_SYNC_KEY = "elasticsearch_last_sync_speakers";
// Above this many changed rows smart mode still syncs incrementally, but says a `full` run may be due.
const LARGE_CHANGE_COUNT = 10000;
const PODCAST_COLUMNS = [
  "id",
  "name",
  "slug",
  "description",
  "categories",
  "image_url",
  "total_episodes_count",
  "itunes_id",
  "pi_popularity_score",
  "pi_priority_score",
  "created_at",
  "updated_at",
].join(",");
const SPEAKER_COLUMNS = [
  "id",
  "slug",
  "first_name",
  "last_name",
  "x_handle",
  "bio",
  "image_url",
  "x_follower_count",
  "created_at",
  "updated_at",
].join(",");
const PODCAST_SYNONYMS = [
  "show,podcast,program,series",
  "episode,ep,show",
  "host,presenter,anchor",
  "joe rogan,jre,joe rogan experience",
  "tim ferriss,tim ferris",
  "conan obrien,conan",
  "marc maron,wtf",
  "howard stern,stern show",
  "talk,conversation,interview,chat,discussion",
  "news,current events,daily news,breaking news",
  "comedy,humor,funny,comedic,stand up,standup",
  "true crime,crime,criminal,murder,investigation",
  "documentary,doc,investigative",
  "educational,learning,tutorial",
  "tech,technology,software,programming,coding",
  "startup,entrepreneur,business,finance,investing",
  "ai,artificial intelligence,machine learning,ml",
  "crypto,cryptocurrency,bitcoin,blockchain",
  "health,wellness,fitness,nutrition,diet",
  "mental health,psychology,therapy,mindfulness",
  "medicine,medical,doctor,physician",
  "sports,athletics,football,basketball,baseball,soccer",
  "music,musician,artist,band",
  "movie,film,cinema,entertainment",
  "gaming,games,video games,esports",
  "culture,society,social,politics,political",
  "science,scientific,research,study",
  "history,historical,past,ancient",
  "philosophy,philosophical,ethics",
  "religion,spiritual,faith,belief",
  "daily,everyday,morning,evening",
  "weekly,week,sunday,monday,tuesday,wednesday,thursday,friday,saturday",
  "live,livestream,streaming,broadcast",
  "recap,review,analysis,breakdown",
];

const runtimeConfig = buildRuntimeConfig();
const supabase = createSupabaseClient(
  runtimeConfig.supabaseUrl,
  runtimeConfig.supabaseServiceRoleKey
);
const elasticsearch = new ElasticsearchClient(runtimeConfig.elasticsearchClientConfig);

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return;
  }

  const contents = fs.readFileSync(filePath, "utf8");
  for (const line of contents.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) {
      continue;
    }

    const match = trimmed.match(/^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)=(.*)$/);
    if (!match) {
      continue;
    }

    const [, key, rawValue] = match;
    if (process.env[key] !== undefined) {
      continue;
    }

    let value = rawValue.trim();
    if (
      (value.startsWith("\"") && value.endsWith("\"")) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    process.env[key] = value.replace(/\\n/g, "\n");
  }
}

function buildRuntimeConfig() {
  const podcastsAlias = process.env.ELASTICSEARCH_PODCASTS_ALIAS || "podcasts_active";
  const speakersAlias = process.env.ELASTICSEARCH_SPEAKERS_ALIAS || "speakers_active";
  const elasticsearchNode = process.env.ELASTICSEARCH_NODE;
  const elasticsearchCloudId = process.env.ELASTICSEARCH_CLOUD_ID;
  const elasticsearchApiKey = process.env.ELASTICSEARCH_API_KEY;
  const elasticsearchUsername = process.env.ELASTICSEARCH_USERNAME;
  const elasticsearchPassword = process.env.ELASTICSEARCH_PASSWORD;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !supabaseServiceRoleKey) {
    throw new Error("Missing Supabase credentials. Expected NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY.");
  }

  if (!elasticsearchNode && !elasticsearchCloudId) {
    throw new Error("Missing Elasticsearch connection details. Expected ELASTICSEARCH_NODE or ELASTICSEARCH_CLOUD_ID.");
  }

  const elasticsearchClientConfig = {
    maxRetries: 3,
    // Bulk writes carry an explicit _id, so a retried request is idempotent. Without
    // retryOnTimeout the client gives up on the first slow bulk, and with 16 shard streams
    // hitting one node a 30s bulk is not rare: one such timeout killed a full rebuild at
    // 1M/2.8M rows.
    requestTimeout: 60000,
    retryOnTimeout: true,
  };

  if (elasticsearchCloudId) {
    elasticsearchClientConfig.cloud = { id: elasticsearchCloudId };
  } else {
    elasticsearchClientConfig.node = elasticsearchNode;
  }

  if (elasticsearchApiKey) {
    elasticsearchClientConfig.auth = { apiKey: elasticsearchApiKey };
  } else if (elasticsearchUsername && elasticsearchPassword) {
    elasticsearchClientConfig.auth = {
      username: elasticsearchUsername,
      password: elasticsearchPassword,
    };
  }

  return {
    // Keep this at or below 1000. PostgREST caps a response at max-rows (1000),
    // and streamRowsById treats a short page as end-of-data, so a larger value
    // makes a full sync stop after one page and report success. See tech-debt.
    batchSize: Math.min(1000, Number.parseInt(process.env.ELASTICSEARCH_SYNC_BATCH_SIZE || "1000", 10)),
    // A full rebuild is bound by Supabase round-trip latency, not by our CPU or
    // by Elasticsearch, so the way to make it fast is to have several requests
    // in flight at once over disjoint slices of the id space.
    shards: Math.max(1, Number.parseInt(process.env.ELASTICSEARCH_SYNC_SHARDS || "8", 10)),
    podcastsAlias,
    speakersAlias,
    podcastsBaseIndex:
      process.env.ELASTICSEARCH_PODCASTS_BASE_INDEX || stripActiveSuffix(podcastsAlias),
    speakersBaseIndex:
      process.env.ELASTICSEARCH_SPEAKERS_BASE_INDEX || stripActiveSuffix(speakersAlias),
    supabaseUrl,
    supabaseServiceRoleKey,
    elasticsearchClientConfig,
  };
}

function stripActiveSuffix(alias) {
  return alias.endsWith("_active") ? alias.slice(0, -"_active".length) : alias;
}

function log(message, details) {
  if (details !== undefined) {
    console.log(`[search-sync] ${message}`, details);
    return;
  }

  console.log(`[search-sync] ${message}`);
}

function ensureArray(value) {
  return Array.isArray(value) ? value : [];
}

function parseArguments(argv) {
  const [modeArg = "smart", targetArg = "all", ...flags] = argv;
  const options = {
    mode: modeArg,
    target: targetArg,
    dryRun: false,
    limit: null,
  };

  for (const flag of flags) {
    if (flag === "--dry-run") {
      options.dryRun = true;
      continue;
    }

    if (flag.startsWith("--limit=")) {
      options.limit = Number.parseInt(flag.split("=")[1], 10);
    }
  }

  if (!["smart", "full", "incremental", "validate"].includes(options.mode)) {
    throw new Error(`Unsupported mode "${options.mode}". Expected smart, full, incremental, or validate.`);
  }

  if (!["all", "podcasts", "speakers"].includes(options.target)) {
    throw new Error(`Unsupported target "${options.target}". Expected all, podcasts, or speakers.`);
  }

  return options;
}

async function getAppConfig(key) {
  const { data, error } = await supabase
    .from("app_configs")
    .select("value")
    .eq("key", key)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data?.value ?? null;
}

/** The switch (`switch.mjs`); a failed read throws, and the caller stops rather than add load. */
async function readSyncMode() {
  return parseSyncMode(await getAppConfig(SEARCH_SYNC_MODE_KEY));
}

/** Stops a full rebuild when the switch no longer allows one (or cannot be read). */
async function assertFullAllowed() {
  let syncMode;
  try {
    syncMode = await readSyncMode();
  } catch (error) {
    throw new SyncStopped(`Could not read ${SEARCH_SYNC_MODE_KEY} (${error?.message ?? error}); stopping the rebuild`);
  }
  if (!allowsFull(syncMode)) {
    throw new SyncStopped(`${SEARCH_SYNC_MODE_KEY} is ${syncMode}; stopping the rebuild`);
  }
}

// How often a running full rebuild re-reads the switch, so flipping it stops the rebuild in seconds.
const SWITCH_CHECK_MS = 10_000;

async function getLastSyncTime(primaryKey, fallbackKeys = []) {
  const keys = [primaryKey, ...fallbackKeys];

  for (const key of keys) {
    const value = await getAppConfig(key);
    if (value) {
      return new Date(value);
    }
  }

  return null;
}

async function saveLastSyncTime(key, timestamp, extraKeys = []) {
  const keys = [key, ...extraKeys];

  for (const configKey of keys) {
    const { error } = await supabase.from("app_configs").upsert(
      {
        key: configKey,
        value: timestamp.toISOString(),
      },
      { onConflict: "key" }
    );

    if (error) {
      throw error;
    }
  }
}

// Smart mode's decision. A full rebuild reads the whole table (2.8M podcasts, from disk on
// production), so smart mode starts one only for an entity never synced: a run with many
// changes goes incremental, and a failed count skips the run. The 2026-10-29 incident: the
// hourly timer rebuilt podcasts in full whenever 6 h had passed or the count timed out. A
// rebuild, which also drops deleted rows, is an explicit `full` run, scheduled off-peak.
async function smartMode(label, lastSyncTime, countChanges) {
  if (!lastSyncTime) {
    log(`No ${label} sync timestamp found; running a full reindex`);
    return "full";
  }
  const changeCount = await countChanges();
  if (changeCount === null) return "skipped";
  if (changeCount === 0) return "no-op";
  if (changeCount > LARGE_CHANGE_COUNT) {
    log(`${changeCount.toLocaleString()} ${label} changed since the last sync; syncing incrementally (run "full ${label}" off-peak to rebuild instead)`);
  }
  return "incremental";
}

// Smart mode's "how much changed since the last sync" question, served by the table's
// updated_at index (podcasts: 2026-10-29). Null when the count fails; smart mode then skips.
async function tryCountRows(table, updatedColumn, since, orFilter = null) {
  try {
    return await countRows(table, updatedColumn, since, orFilter);
  } catch (error) {
    log(`Could not count changed ${table} rows since ${since.toISOString()}; skipping this run`, {
      code: error?.code,
      message: error?.message,
    });
    return null;
  }
}

async function countRows(table, updatedColumn, since, orFilter = null) {
  let query = supabase
    .from(table)
    .select("*", { count: "exact", head: true })
    .gte(updatedColumn, since.toISOString());

  if (orFilter) {
    query = query.or(orFilter);
  }

  const { count, error } = await query;

  if (error) {
    throw error;
  }

  return count || 0;
}

// Whole-table count: exact when Supabase can answer, otherwise the planner's estimate.
// On production the exact count over 2.83M podcasts hits PostgREST's statement timeout
// (8.6s, 500 with an empty message) while `planned` answers in under a second. The count
// only feeds the progress line, the validate report and the partial-index guard, so an
// estimate is fine as long as callers know it is one.
async function countTableRows(table, orFilter = null) {
  for (const mode of ["exact", "planned"]) {
    let query = supabase.from(table).select("*", { count: mode, head: true });
    if (orFilter) {
      query = query.or(orFilter);
    }
    const { count, error } = await query;
    if (!error) {
      return { count: count || 0, exact: mode === "exact" };
    }
    if (mode === "planned") {
      throw error;
    }
    log(`Exact count of ${table} failed; falling back to the planner estimate`, {
      code: error?.code,
      message: error?.message,
    });
  }
  throw new Error(`countTableRows(${table}) exhausted its modes`);
}

// Split the uuid space into `shards` contiguous, disjoint ranges on the first
// four hex digits. Postgres orders uuid bytewise, so these compare correctly and
// every row lands in exactly one shard. Ends are open so nothing falls outside.
function uuidShardRanges(shards) {
  const buckets = 0x10000;
  const boundary = (value) =>
    `${value.toString(16).padStart(4, "0")}0000-0000-0000-0000-000000000000`;

  return Array.from({ length: shards }, (_, i) => ({
    lower: i === 0 ? null : boundary(Math.floor((i * buckets) / shards)),
    upper: i === shards - 1 ? null : boundary(Math.floor(((i + 1) * buckets) / shards)),
  }));
}

async function* streamRowsById({
  table,
  columns,
  batchSize,
  limit,
  orFilter = null,
  lower = null,
  upper = null,
}) {
  let lastId = null;
  let processed = 0;

  while (!limit || processed < limit) {
    const currentBatchSize = limit ? Math.min(batchSize, limit - processed) : batchSize;
    let query = supabase
      .from(table)
      .select(columns)
      .order("id", { ascending: true })
      .limit(currentBatchSize);

    // Within a shard the keyset cursor replaces the lower bound once we have one.
    if (lastId) {
      query = query.gt("id", lastId);
    } else if (lower) {
      query = query.gte("id", lower);
    }

    if (upper) {
      query = query.lt("id", upper);
    }

    if (orFilter) {
      query = query.or(orFilter);
    }

    const { data, error } = await query;
    if (error) {
      throw error;
    }

    const rows = ensureArray(data);
    if (rows.length === 0) {
      break;
    }

    processed += rows.length;
    lastId = rows[rows.length - 1].id;

    yield rows;

    if (rows.length < currentBatchSize) {
      break;
    }
  }
}

async function fetchUpdatedRows({ table, columns, updatedColumn, since, batchSize, orFilter = null }) {
  const rows = [];
  let offset = 0;

  while (true) {
    let query = supabase
      .from(table)
      .select(columns)
      .gte(updatedColumn, since.toISOString())
      .order(updatedColumn, { ascending: true })
      .range(offset, offset + batchSize - 1);

    if (orFilter) {
      query = query.or(orFilter);
    }

    const { data, error } = await query;

    if (error) {
      throw error;
    }

    const batch = ensureArray(data);
    rows.push(...batch);

    if (batch.length < batchSize) {
      break;
    }

    offset += batchSize;
  }

  return rows;
}

function buildPodcastDocument(podcast) {
  const safePopularityScore = Math.max(1, (podcast.pi_popularity_score || 0) + 1);
  const safeEpisodeCount = Math.max(1, podcast.total_episodes_count || 0);
  const categories = ensureArray(podcast.categories);

  return {
    id: podcast.id,
    name: podcast.name,
    slug: podcast.slug,
    description: podcast.description,
    categories,
    image_url: podcast.image_url,
    total_episodes_count: safeEpisodeCount,
    pi_popularity_score: safePopularityScore,
    name_suggest: {
      input: [podcast.name, ...podcast.name.split(" ").filter((word) => word.length > 2), ...categories],
      weight: Math.round(safePopularityScore),
    },
    search_text: [podcast.name, podcast.description, categories.join(" ")].filter(Boolean).join(" "),
    created_at: podcast.created_at,
    updated_at: podcast.updated_at,
  };
}

function buildSpeakerDocument(speaker) {
  const fullName = [speaker.first_name, speaker.last_name].filter(Boolean).join(" ").trim();
  const safeFollowerCount = Math.max(1, speaker.x_follower_count || 0);

  return {
    id: speaker.id,
    // Canonical profile slug — search consumers need it to vote for /
    // link to X-less speakers (null x_handle).
    slug: speaker.slug,
    first_name: speaker.first_name,
    last_name: speaker.last_name,
    full_name: fullName,
    x_handle: speaker.x_handle,
    bio: speaker.bio,
    image_url: speaker.image_url,
    x_follower_count: safeFollowerCount,
    name_suggest: {
      input: [fullName, speaker.first_name, speaker.last_name, speaker.x_handle].filter(Boolean),
      weight: Math.min(100, Math.floor(Math.log10(safeFollowerCount + 1) * 10)),
    },
    search_text: [fullName, speaker.x_handle, speaker.bio].filter(Boolean).join(" "),
    created_at: speaker.created_at,
    updated_at: speaker.updated_at,
  };
}

function getPodcastIndexDefinition() {
  return {
    settings: {
      refresh_interval: "60s",
      analysis: {
        analyzer: {
          // For name field: no stop filter. Podcast names are proper nouns where
          // stop words are significant ("All-In", "The Joe Rogan Experience",
          // "This American Life"). Removing them kills text match signal.
          podcast_name_nostop: {
            type: "custom",
            tokenizer: "standard",
            filter: ["lowercase", "synonym_filter", "stemmer", "podcast_edge_ngram"],
          },
          // For search_text (name + description + categories): keep stop filter
          // but run synonyms first so compound terms like "joe rogan" match
          // before individual tokens get eaten.
          podcast_name_analyzer: {
            type: "custom",
            tokenizer: "standard",
            filter: ["lowercase", "synonym_filter", "stop", "stemmer", "podcast_edge_ngram"],
          },
          autocomplete_analyzer: {
            type: "custom",
            tokenizer: "standard",
            filter: ["lowercase", "autocomplete_filter"],
          },
          autocomplete_search_analyzer: {
            type: "custom",
            tokenizer: "standard",
            filter: ["lowercase"],
          },
        },
        filter: {
          podcast_edge_ngram: {
            type: "edge_ngram",
            min_gram: 2,
            max_gram: 10,
          },
          autocomplete_filter: {
            type: "edge_ngram",
            min_gram: 2,
            max_gram: 12,
          },
          synonym_filter: {
            type: "synonym",
            synonyms: PODCAST_SYNONYMS,
          },
        },
      },
    },
    mappings: {
      properties: {
        id: { type: "keyword" },
        name: {
          type: "text",
          analyzer: "podcast_name_nostop",
          fields: {
            raw: { type: "keyword" },
            autocomplete: {
              type: "text",
              analyzer: "autocomplete_analyzer",
              search_analyzer: "autocomplete_search_analyzer",
            },
          },
        },
        slug: { type: "keyword" },
        description: { type: "text", analyzer: "standard" },
        categories: {
          type: "keyword",
          fields: {
            text: { type: "text", analyzer: "standard" },
          },
        },
        image_url: { type: "keyword", index: false },
        total_episodes_count: {
          type: "integer",
          fields: {
            rank: { type: "rank_feature" },
          },
        },
        pi_popularity_score: {
          type: "float",
          fields: {
            rank: {
              type: "rank_feature",
              positive_score_impact: true,
            },
          },
        },
        name_suggest: {
          type: "completion",
          analyzer: "simple",
          preserve_separators: true,
          preserve_position_increments: true,
          max_input_length: 50,
        },
        search_text: {
          type: "text",
          analyzer: "podcast_name_analyzer",
        },
        created_at: { type: "date" },
        updated_at: { type: "date" },
      },
    },
  };
}

function getSpeakerIndexDefinition() {
  return {
    settings: {
      refresh_interval: "60s",
      analysis: {
        analyzer: {
          speaker_name_analyzer: {
            type: "custom",
            tokenizer: "standard",
            filter: ["lowercase", "stop", "stemmer", "speaker_edge_ngram"],
          },
          autocomplete_analyzer: {
            type: "custom",
            tokenizer: "standard",
            filter: ["lowercase", "autocomplete_filter"],
          },
          autocomplete_search_analyzer: {
            type: "custom",
            tokenizer: "standard",
            filter: ["lowercase"],
          },
        },
        filter: {
          speaker_edge_ngram: {
            type: "edge_ngram",
            min_gram: 2,
            max_gram: 10,
          },
          autocomplete_filter: {
            type: "edge_ngram",
            min_gram: 2,
            max_gram: 12,
          },
        },
      },
    },
    mappings: {
      properties: {
        id: { type: "keyword" },
        slug: { type: "keyword" },
        first_name: {
          type: "text",
          analyzer: "speaker_name_analyzer",
          fields: {
            raw: { type: "keyword" },
            autocomplete: {
              type: "text",
              analyzer: "autocomplete_analyzer",
              search_analyzer: "autocomplete_search_analyzer",
            },
          },
        },
        last_name: {
          type: "text",
          analyzer: "speaker_name_analyzer",
          fields: {
            raw: { type: "keyword" },
            autocomplete: {
              type: "text",
              analyzer: "autocomplete_analyzer",
              search_analyzer: "autocomplete_search_analyzer",
            },
          },
        },
        full_name: {
          type: "text",
          analyzer: "speaker_name_analyzer",
          fields: {
            raw: { type: "keyword" },
            autocomplete: {
              type: "text",
              analyzer: "autocomplete_analyzer",
              search_analyzer: "autocomplete_search_analyzer",
            },
          },
        },
        x_handle: {
          type: "keyword",
          fields: {
            text: { type: "text", analyzer: "standard" },
          },
        },
        bio: { type: "text", analyzer: "standard" },
        image_url: { type: "keyword", index: false },
        x_follower_count: {
          type: "integer",
          fields: {
            rank: { type: "rank_feature" },
          },
        },
        name_suggest: {
          type: "completion",
          analyzer: "simple",
          preserve_separators: true,
          preserve_position_increments: true,
          max_input_length: 50,
        },
        search_text: {
          type: "text",
          analyzer: "speaker_name_analyzer",
        },
        created_at: { type: "date" },
        updated_at: { type: "date" },
      },
    },
  };
}

async function createIndex(indexName, definition) {
  await elasticsearch.indices.create({
    index: indexName,
    ...definition,
  });
}

async function getAliasIndices(alias) {
  try {
    const aliasInfo = await elasticsearch.indices.getAlias({ name: alias });
    return Object.keys(aliasInfo);
  } catch (error) {
    if (error.meta?.statusCode === 404) {
      return [];
    }

    throw error;
  }
}

async function bulkIndexRows(indexName, rows, transform) {
  if (rows.length === 0) {
    return 0;
  }

  const operations = rows.flatMap((row) => [
    {
      index: {
        _index: indexName,
        _id: row.id,
      },
    },
    transform(row),
  ]);

  const response = await elasticsearch.bulk({
    operations,
    refresh: false,
  });

  if (!response.errors) {
    return rows.length;
  }

  const failures = response.items.filter((item) => item.index?.error);
  failures.forEach((item) => {
    console.error("[search-sync] Failed to index record", item.index?._id, item.index?.error);
  });

  return rows.length - failures.length;
}

async function reindexAlias({
  alias,
  baseIndex,
  indexDefinition,
  createRowStream,
  countRows,
  limit,
  shards = 1,
  transform,
  dryRun,
}) {
  let successfullyIndexed = 0;

  // This was a full throwaway pass over createRowStream() whose only product was
  // the number in the log line below, so every full sync read the whole table
  // twice. On 2.8M podcasts that's ~5,600 extra round trips and about half the
  // runtime. PostgREST answers the same question in one head request.
  const counted = await countRows();
  const totalProcessed = limit ? Math.min(counted.count, limit) : counted.count;

  if (dryRun) {
    return { totalProcessed, successfullyIndexed: totalProcessed, newIndexName: null };
  }

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-").toLowerCase();
  const newIndexName = `${baseIndex}_${timestamp}`;
  const oldIndices = await getAliasIndices(alias);

  try {
    await createIndex(newIndexName, indexDefinition);
    log(
      `Created ${newIndexName}; indexing ${totalProcessed.toLocaleString()}${counted.exact ? "" : " (estimated)"} records before alias switch`
    );

    // --limit is a smoke-test knob and means "the first N by id", which sharding
    // would break, so it stays single-stream. Everything else fans out.
    const ranges =
      limit || shards <= 1 ? [{ lower: null, upper: null }] : uuidShardRanges(shards);

    let lastLogged = 0;
    // One failing shard has to stop the others BEFORE the catch below deletes the new
    // index. With a plain Promise.all the first rejection fell straight through to that
    // delete while the remaining shards kept bulk-writing into a name that no longer
    // existed, for the rest of the table (observed live: ~94k index_not_found failures
    // after one ES request timeout at 1M/2.8M rows, and a process that never exited
    // because the orphaned shards kept the event loop alive).
    let abortError = null;
    let switchCheckedAt = Date.now();
    const shardRuns = ranges.map(async (range) => {
      for await (const rows of createRowStream(range)) {
        if (abortError) {
          return;
        }
        if (Date.now() - switchCheckedAt >= SWITCH_CHECK_MS) {
          switchCheckedAt = Date.now();
          await assertFullAllowed();
        }
        // Must NOT be `successfullyIndexed += await ...`. That reads the left
        // operand before awaiting, so with shards running concurrently every
        // task adds to the same stale value and the last write wins, an
        // undercount that looks like silently dropped rows. Await first, then
        // add: no await sits between the read and the write.
        const indexed = await bulkIndexRows(newIndexName, rows, transform);
        successfullyIndexed += indexed;

        // Without this a 2.8M-row rebuild prints nothing for an hour and looks hung.
        if (successfullyIndexed - lastLogged >= 100000) {
          lastLogged = successfullyIndexed;
          log(`  ${successfullyIndexed.toLocaleString()} / ${totalProcessed.toLocaleString()} indexed`);
        }
      }
    });
    await Promise.allSettled(
      shardRuns.map((run) =>
        run.catch((error) => {
          abortError ??= error;
        })
      )
    );
    if (abortError) {
      throw abortError;
    }

    // The alias must never move onto a partial or empty index: a truncated stream
    // (PostgREST's short-page behaviour, see tech-debt) or a run of rejected bulk items
    // would otherwise be swapped in and reported as success. The Supabase count cannot
    // answer this on the largest index, since its exact count times out there and left the
    // old `counted.exact` gate switched off for the one index that needs it (see
    // tech-debt). The index being replaced holds the answer exactly and locally, so
    // compare against that. 5% because real drift over a rebuild is ~0 rows, while the
    // failures worth stopping are big: an empty shard costs a shard's worth of rows, and
    // a batch size above PostgREST's cap costs 99.9% of them.
    if (!limit) {
      const previousCount = oldIndices.length
        ? (await elasticsearch.count({ index: alias })).count
        : 0;

      if (
        successfullyIndexed === 0 ||
        (previousCount > 0 && successfullyIndexed < previousCount * 0.95)
      ) {
        throw new Error(
          `Indexed ${successfullyIndexed.toLocaleString()} rows against ${previousCount.toLocaleString()} in the index being replaced; not switching ${alias}`
        );
      }
    }

    await elasticsearch.indices.refresh({ index: newIndexName });

    const actions = [
      ...oldIndices.map((index) => ({ remove: { index, alias } })),
      { add: { index: newIndexName, alias } },
    ];

    await elasticsearch.indices.updateAliases({ actions });

    if (oldIndices.length > 0) {
      await Promise.allSettled(oldIndices.map((index) => elasticsearch.indices.delete({ index })));
    }

    // Merge the fresh index down to one segment per shard. A full rebuild is
    // write-once, and an unmerged podcasts index (~60 segments) made every
    // search noticeably slower and ate page cache. Runs after the swap so it
    // never delays the cutover, and in the background (wait_for_completion
    // false) because it takes ~10 min, well past the client's requestTimeout.
    // Best effort: a failed merge just leaves the index as it was.
    try {
      const merge = await elasticsearch.indices.forcemerge({
        index: newIndexName,
        max_num_segments: 1,
        wait_for_completion: false,
      });
      console.log(`[search-sync] Force merge of ${newIndexName} started (task ${merge.task ?? "n/a"})`);
    } catch (mergeError) {
      console.warn(`[search-sync] Force merge of ${newIndexName} failed to start:`, mergeError?.message ?? mergeError);
    }

    return { totalProcessed, successfullyIndexed, newIndexName };
  } catch (error) {
    try {
      await elasticsearch.indices.delete({ index: newIndexName });
    } catch {
      // Ignore cleanup errors here; the original failure is the actionable one.
    }

    throw error;
  }
}

async function upsertRowsToAlias(alias, rows, transform, dryRun) {
  if (dryRun) {
    return { totalProcessed: rows.length, successfullyIndexed: rows.length };
  }

  const successfullyIndexed = await bulkIndexRows(alias, rows, transform);
  await elasticsearch.indices.refresh({ index: alias });
  return { totalProcessed: rows.length, successfullyIndexed };
}

async function syncPodcasts(mode, options) {
  const lastSyncTime = await getLastSyncTime(PODCAST_SYNC_KEY, [PODCAST_SYNC_LEGACY_KEY]);

  if (mode === "validate") {
    return validateEntity({
      label: "podcasts",
      table: "podcasts",
      alias: runtimeConfig.podcastsAlias,
    });
  }

  if (mode === "incremental" && !lastSyncTime) {
    log("No podcast sync timestamp found; falling back to a full reindex");
    mode = "full";
  }

  if (mode === "smart") {
    // Podcast search docs are sourced directly from podcasts; nomination search is enriched at request time.
    mode = await smartMode("podcasts", lastSyncTime, () => tryCountRows("podcasts", "updated_at", lastSyncTime));
    if (mode === "no-op" || mode === "skipped") {
      return { strategy: mode, totalProcessed: 0, successfullyIndexed: 0 };
    }
  }

  if (mode === "full" && !allowsFull(options.syncMode)) {
    log(`${SEARCH_SYNC_MODE_KEY} is ${options.syncMode}; refusing a full rebuild of podcasts`);
    return { strategy: "refused", totalProcessed: 0, successfullyIndexed: 0 };
  }

  if (mode === "full") {
    const buildRowStream = (range = {}) =>
      streamRowsById({
        table: "podcasts",
        columns: PODCAST_COLUMNS,
        batchSize: runtimeConfig.batchSize,
        limit: options.limit,
        ...range,
      });

    const result = await reindexAlias({
      alias: runtimeConfig.podcastsAlias,
      baseIndex: runtimeConfig.podcastsBaseIndex,
      indexDefinition: getPodcastIndexDefinition(),
      createRowStream: buildRowStream,
      countRows: () => countTableRows("podcasts"),
      limit: options.limit,
      shards: runtimeConfig.shards,
      transform: buildPodcastDocument,
      dryRun: options.dryRun,
    });

    if (!options.dryRun) {
      await saveLastSyncTime(PODCAST_SYNC_KEY, new Date(), [PODCAST_SYNC_LEGACY_KEY]);
    }

    return { strategy: "full", ...result };
  }

  const updatedRows = await fetchUpdatedRows({
    table: "podcasts",
    columns: PODCAST_COLUMNS,
    updatedColumn: "updated_at",
    since: lastSyncTime,
    batchSize: runtimeConfig.batchSize,
  });
  const limitedRows = options.limit ? updatedRows.slice(0, options.limit) : updatedRows;
  const result = await upsertRowsToAlias(
    runtimeConfig.podcastsAlias,
    limitedRows,
    buildPodcastDocument,
    options.dryRun
  );

  if (!options.dryRun) {
    await saveLastSyncTime(PODCAST_SYNC_KEY, new Date(), [PODCAST_SYNC_LEGACY_KEY]);
  }

  return { strategy: "incremental", ...result };
}

// Discovery filter: scraped public figures (profile_type='reserved') OR
// registered KOLs (node_type='kol'). Mirrors the filter in
// app/api/v2/profiles/search/handler.ts — single source of truth.
const SPEAKER_OR_FILTER = "profile_type.eq.reserved,node_type.eq.kol";

// NOTE on ES document _id: buildSpeakerDocument sets id=profiles.id.
// Previously the source was reserved_profiles and docs used reserved_profiles.id.
// Full syncs (reindexAlias) create a brand-new index and atomically swap the
// alias — stale old-id docs are deleted with the old index, so the id swap is
// safe on full rebuilds.
// Incremental upserts write to the live alias by profiles.id, leaving any
// stale docs (keyed by the old reserved_profiles.id) in place until the next
// full sync. To clean up after first deployment, run:
//   node scripts/search-sync/run.mjs full speakers
async function syncSpeakers(mode, options) {
  const lastSyncTime = await getLastSyncTime(SPEAKER_SYNC_KEY);

  if (mode === "validate") {
    return validateEntity({
      label: "speakers",
      table: "profiles",
      orFilter: SPEAKER_OR_FILTER,
      alias: runtimeConfig.speakersAlias,
    });
  }

  if (mode === "incremental" && !lastSyncTime) {
    log("No speaker sync timestamp found; falling back to a full reindex");
    mode = "full";
  }

  if (mode === "smart") {
    mode = await smartMode("speakers", lastSyncTime, () => tryCountRows("profiles", "updated_at", lastSyncTime, SPEAKER_OR_FILTER));
    if (mode === "no-op" || mode === "skipped") {
      return { strategy: mode, totalProcessed: 0, successfullyIndexed: 0 };
    }
  }

  if (mode === "full" && !allowsFull(options.syncMode)) {
    log(`${SEARCH_SYNC_MODE_KEY} is ${options.syncMode}; refusing a full rebuild of speakers`);
    return { strategy: "refused", totalProcessed: 0, successfullyIndexed: 0 };
  }

  if (mode === "full") {
    const buildRowStream = (range = {}) =>
      streamRowsById({
        table: "profiles",
        columns: SPEAKER_COLUMNS,
        batchSize: runtimeConfig.batchSize,
        limit: options.limit,
        orFilter: SPEAKER_OR_FILTER,
        ...range,
      });

    const result = await reindexAlias({
      alias: runtimeConfig.speakersAlias,
      baseIndex: runtimeConfig.speakersBaseIndex,
      indexDefinition: getSpeakerIndexDefinition(),
      createRowStream: buildRowStream,
      countRows: () => countTableRows("profiles", SPEAKER_OR_FILTER),
      limit: options.limit,
      shards: runtimeConfig.shards,
      transform: buildSpeakerDocument,
      dryRun: options.dryRun,
    });

    if (!options.dryRun) {
      await saveLastSyncTime(SPEAKER_SYNC_KEY, new Date());
    }

    return { strategy: "full", ...result };
  }

  const updatedRows = await fetchUpdatedRows({
    table: "profiles",
    columns: SPEAKER_COLUMNS,
    updatedColumn: "updated_at",
    since: lastSyncTime,
    batchSize: runtimeConfig.batchSize,
    orFilter: SPEAKER_OR_FILTER,
  });
  const limitedRows = options.limit ? updatedRows.slice(0, options.limit) : updatedRows;
  const result = await upsertRowsToAlias(
    runtimeConfig.speakersAlias,
    limitedRows,
    buildSpeakerDocument,
    options.dryRun
  );

  if (!options.dryRun) {
    await saveLastSyncTime(SPEAKER_SYNC_KEY, new Date());
  }

  return { strategy: "incremental", ...result };
}

async function validateEntity({ label, table, orFilter = null, alias }) {
  const { count: sourceCount, exact: sourceCountExact } = await countTableRows(table, orFilter);

  let indexCount = 0;
  try {
    const response = await elasticsearch.count({ index: alias });
    indexCount = response.count || 0;
  } catch (error) {
    if (error.meta?.statusCode !== 404) {
      throw error;
    }
  }

  const countDifference = Math.abs(sourceCount - indexCount);
  return {
    strategy: "validate",
    entity: label,
    sourceCount,
    sourceCountExact,
    indexCount,
    countDifference,
    // An estimated source count can only ever be roughly in sync.
    isInSync: sourceCountExact ? countDifference === 0 : countDifference <= sourceCount * 0.01,
  };
}

async function main() {
  const options = parseArguments(process.argv.slice(2));
  const results = [];

  try {
    options.syncMode = await readSyncMode();
  } catch (error) {
    log(`Could not read ${SEARCH_SYNC_MODE_KEY}; skipping this run`, { message: error?.message });
    return;
  }
  if (!allowsRun(options.syncMode)) {
    log(`${SEARCH_SYNC_MODE_KEY} is off; skipping this run`);
    return;
  }

  log(`Running ${options.mode} sync for ${options.target} (${SEARCH_SYNC_MODE_KEY}: ${options.syncMode})`);

  if (options.target === "all" || options.target === "podcasts") {
    results.push({
      entity: "podcasts",
      ...(await syncPodcasts(options.mode, options)),
    });
  }

  if (options.target === "all" || options.target === "speakers") {
    results.push({
      entity: "speakers",
      ...(await syncSpeakers(options.mode, options)),
    });
  }

  results.forEach((result) => {
    log(`${result.entity} -> ${result.strategy}`, result);
  });
}

main().catch((error) => {
  if (error instanceof SyncStopped) {
    log(error.message);
    return;
  }
  console.error("[search-sync] Sync failed", error);
  process.exitCode = 1;
});
