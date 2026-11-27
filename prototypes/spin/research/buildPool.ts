/**
 * Builds Spin's committed pool (lib/spin/pool/spinData.json) with the research prompt.
 *
 *   npx tsx prototypes/spin/research/buildPool.ts --trial      one small batch, printed, nothing written
 *   npx tsx prototypes/spin/research/buildPool.ts              build, or top up: it starts from the committed pool
 *   npx tsx prototypes/spin/research/buildPool.ts --resume     also fold in build-checkpoint.json (after a crash)
 *
 * Reads ANTHROPIC_API_KEY from the environment or .env.local (never printed).
 * Talks to production dLogos with GET requests only, to prove every person and
 * every real nomination exists there. Writes two files: the pool, and a report
 * of what was dropped and what the run used.
 */
import { readFileSync, writeFileSync } from "fs";
import { join } from "path";
import type { SpinCard, SpinShow, SpinSpeaker } from "../components/types";
import { OUT_OF_CREDIT, ResearchCallError } from "./anthropic";
import { runLaneBatch, runRealBatch, type PoolSnapshot } from "./generate";
import { SPIN_LANES, cleanLanes, isSpinLane, type SpinLane } from "./lanes";
import { makeFetchJson, showNominations, type ProdNomination } from "./prod";
import { RESEARCH_PROMPT_VERSION } from "./prompt";
import { normalizeCategorySlugs } from "../../../constants/categories";

const ROOT = join(__dirname, "..");
const POOL_FILE = join(__dirname, "../../../lib/spin/pool/spinData.json");
const SHOWS_FILE = join(__dirname, "../../../lib/spin/pool/shows.json");
const REPORT_FILE = join(__dirname, "build-report.json");
const CHECKPOINT_FILE = join(__dirname, "build-checkpoint.json");

const TARGET_TOTAL = 250;
const REAL_TARGET = 50;
const BATCH = 12;
const CONCURRENCY = 3;
const MAX_FRESH_BATCHES = 32;
const REAL_MIN_FOLLOWERS = 100000;
const REAL_PER_SHOW = 2;

/** The registry has no comedy slug, so the comedians among the hand-written set are said plainly. */
const LEGACY_LANES: Record<string, SpinLane[]> = {
  "shane-gillis": ["comedy"],
  "stephen-colbert": ["comedy", "culture"],
};

function apiKey(): string {
  if (process.env.ANTHROPIC_API_KEY) return process.env.ANTHROPIC_API_KEY;
  try {
    const line = readFileSync(join(ROOT, "..", "..", ".env.local"), "utf8").split("\n").find((l) => l.startsWith("ANTHROPIC_API_KEY="));
    const v = line?.slice("ANTHROPIC_API_KEY=".length).trim().replace(/^["']|["']$/g, "");
    if (v) return v;
  } catch {
    // fall through
  }
  throw new Error("ANTHROPIC_API_KEY is not set");
}

function loadShows(): SpinShow[] {
  const raw = JSON.parse(readFileSync(SHOWS_FILE, "utf8")) as { shows: Array<SpinShow & { prodCategories?: string[] }> };
  return raw.shows.map(({ prodCategories, ...s }) => ({ ...s, lanes: cleanLanes(s.lanes), categories: normalizeCategorySlugs(prodCategories ?? []) }));
}

/**
 * Whatever the committed pool already holds, minus anyone who has no dLogos page (the pool must only hold real
 * people). The first build read the hand-written set here; a rebuild reads the previous build and keeps it.
 */
function loadLegacy(shows: SpinShow[]): { speakers: SpinSpeaker[]; cards: SpinCard[]; droppedPeople: string[] } {
  const raw = JSON.parse(readFileSync(POOL_FILE, "utf8")) as { speakers: Array<SpinSpeaker & { whyNow?: string }>; cards: SpinCard[] };
  const showKeys = new Set(shows.map((s) => s.key));
  const keep = raw.speakers.filter((s) => s.dlogosSlug);
  const droppedPeople = raw.speakers.filter((s) => !s.dlogosSlug).map((s) => s.name);
  const speakers = keep.map(({ whyNow: _w, ...s }) => ({
    ...s,
    lanes: LEGACY_LANES[s.key] ?? cleanLanes(s.lanes),
    categories: s.categories ?? [],
  }));
  const keys = new Set(speakers.map((s) => s.key));
  const cards = raw.cards
    .filter((c) => keys.has(c.speakerKey) && showKeys.has(c.showKey))
    .map((c) => ({ ...c, origin: c.origin ?? ("handwritten" as const), lane: c.lane ?? speakers.find((s) => s.key === c.speakerKey)?.lanes?.[0] }));
  return { speakers, cards, droppedPeople };
}

/** Real nominations on the verified shows, famous nominees only, a couple per show so no one show owns the jackpots. */
async function pickRealNominations(fetchJson: ReturnType<typeof makeFetchJson>, shows: SpinShow[], pool: PoolSnapshot) {
  const taken = new Set(pool.cards.map((c) => `${pool.speakers.find((s) => s.key === c.speakerKey)?.dlogosSlug}|${c.showKey}`));
  const all: Array<ProdNomination & { show: SpinShow }> = [];
  for (const show of shows) {
    if (!show.dlogosId) continue;
    const rows = await showNominations(fetchJson, show.dlogosId, 25);
    rows
      .filter((r) => r.person.followers >= REAL_MIN_FOLLOWERS && r.votes >= 2 && !taken.has(`${r.person.slug}|${show.key}`))
      .slice(0, REAL_PER_SHOW)
      .forEach((r) => all.push({ ...r, show }));
  }
  const seenPeople = new Set<string>();
  return all
    .sort((a, b) => b.votes - a.votes)
    .filter((r) => (seenPeople.has(r.person.slug) ? false : (seenPeople.add(r.person.slug), true)))
    .slice(0, REAL_TARGET);
}

function merge(pool: PoolSnapshot, add: { speakers: SpinSpeaker[]; cards: SpinCard[] }): void {
  const have = new Set(pool.speakers.map((s) => s.key));
  for (const s of add.speakers) if (!have.has(s.key)) (pool.speakers.push(s), have.add(s.key));
  const pairs = new Set(pool.cards.map((c) => `${c.speakerKey}|${c.showKey}`));
  for (const c of add.cards) if (!pairs.has(`${c.speakerKey}|${c.showKey}`)) (pool.cards.push(c), pairs.add(`${c.speakerKey}|${c.showKey}`));
  // Every batch is paid for: keep it on disk so a crash later in the run loses nothing (--resume picks it up).
  writeFileSync(CHECKPOINT_FILE, JSON.stringify({ speakers: pool.speakers, cards: pool.cards }) + "\n");
}

/** Why a batch lost what it lost, as counts, so a thin batch is diagnosable while the build is still running. */
function whyDropped(dropped: Array<{ reason: string }>): string {
  const counts: Record<string, number> = {};
  for (const d of dropped) {
    const key = d.reason.replace(/:.*$/, "");
    counts[key] = (counts[key] ?? 0) + 1;
  }
  const parts = Object.entries(counts).map(([k, n]) => `${n} ${k}`);
  return parts.length ? `  dropped: ${parts.join("; ")}` : "";
}

async function main() {
  const trialAt = process.argv.indexOf("--trial");
  const trial = trialAt !== -1;
  const trialLane: SpinLane = isSpinLane(process.argv[trialAt + 1]) ? (process.argv[trialAt + 1] as SpinLane) : "comedy";
  const key = apiKey();
  const fetchJson = makeFetchJson();
  const today = new Date().toISOString().slice(0, 10);
  const deps = { apiKey: key, fetchJson, today };
  const shows = loadShows();
  const legacy = loadLegacy(shows);
  const pool: PoolSnapshot = { speakers: legacy.speakers, shows, cards: legacy.cards };
  if (process.argv.includes("--resume")) {
    const saved = JSON.parse(readFileSync(CHECKPOINT_FILE, "utf8")) as { speakers: SpinSpeaker[]; cards: SpinCard[] };
    merge(pool, saved);
    console.log(`resumed from checkpoint: ${pool.cards.length} cards`);
  }
  const usage = { inputTokens: 0, outputTokens: 0, searches: 0, calls: 0 };
  const dropped: Array<{ name: string; showKey: string; reason: string }> = [];
  const tally = (r: { usage: typeof usage | { inputTokens: number; outputTokens: number; searches: number } }) => {
    usage.inputTokens += r.usage.inputTokens;
    usage.outputTokens += r.usage.outputTokens;
    usage.searches += r.usage.searches;
    usage.calls += 1;
  };

  if (trial) {
    const t0 = Date.now();
    const r = await runLaneBatch(deps, pool, trialLane, 8);
    tally(r);
    console.log(JSON.stringify({ seconds: Math.round((Date.now() - t0) / 1000), usage, dropped: r.dropped, speakers: r.speakers.map((s) => `${s.name} (${s.dlogosSlug}, ${s.followers})`) }, null, 2));
    for (const c of r.cards) console.log(`\n[${c.verdict}/${c.lane}] ${c.speakerKey} x ${c.showKey}\n  ${c.headline}\n  ${c.line}\n  why: ${c.whyNow}\n  src: ${c.sources.map((s) => `${s.publisher} ${s.date ?? ""}`).join("; ")}\n  hype: ${c.share?.hype}`);
    return;
  }

  // 1. Real nominations, written up by the same prompt in describe mode.
  // A resumed build tops up to the target: nominations already in the pool are not picked again.
  const alreadyReal = pool.cards.filter((c) => c.origin === "real").length;
  const real = alreadyReal >= REAL_TARGET ? [] : (await pickRealNominations(fetchJson, shows, pool)).slice(0, REAL_TARGET - alreadyReal);
  console.log(`real nominations picked: ${real.length}`);
  for (let i = 0; i < real.length; i += BATCH) {
    const chunk = real.slice(i, i + BATCH);
    try {
      const r = await runRealBatch(deps, pool, chunk.map((n) => ({ person: n.person, nomineeSlug: n.nomineeSlug, showKey: n.show.key, votes: n.votes })));
      tally(r);
      dropped.push(...r.dropped);
      merge(pool, r);
      console.log(`describe ${i / BATCH + 1}: +${r.cards.length} (pool ${pool.cards.length})${whyDropped(r.dropped)}`);
    } catch (e) {
      console.log(`describe ${i / BATCH + 1} failed: ${(e as Error).message}`);
      if (e instanceof ResearchCallError && e.code === OUT_OF_CREDIT) break;
    }
  }

  // 2. Fresh pairings until the pool reaches the target: one lane per batch, lanes in rotation.
  let batchNo = 0;
  let outOfCredit = false;
  while (!outOfCredit && pool.cards.length < TARGET_TOTAL && batchNo < MAX_FRESH_BATCHES) {
    const wave: SpinLane[] = Array.from({ length: CONCURRENCY }, (_, j) => SPIN_LANES[(batchNo + j) % SPIN_LANES.length]);
    const results = await Promise.allSettled(wave.map((lane) => runLaneBatch(deps, pool, lane, BATCH)));
    results.forEach((res, j) => {
      batchNo += 1;
      if (res.status === "rejected") {
        // Out of credit stops the run: every later batch would fail the same way. What was built is written below,
        // and running the build again keeps it and carries on.
        if (res.reason instanceof ResearchCallError && res.reason.code === OUT_OF_CREDIT) outOfCredit = true;
        return void console.log(`lane ${batchNo} [${wave[j]}] failed: ${(res.reason as Error).message}`);
      }
      tally(res.value);
      dropped.push(...res.value.dropped);
      merge(pool, res.value);
      console.log(`lane ${batchNo} [${wave[j]}]: +${res.value.cards.length} (pool ${pool.cards.length})${whyDropped(res.value.dropped)}`);
    });
  }

  const usedSpeakers = new Set(pool.cards.map((c) => c.speakerKey));
  const speakers = pool.speakers.filter((s) => usedSpeakers.has(s.key));
  const count = <K extends string>(get: (c: SpinCard) => K | undefined) =>
    pool.cards.reduce<Record<string, number>>((acc, c) => ((acc[get(c) ?? "?"] = (acc[get(c) ?? "?"] ?? 0) + 1), acc), {});

  writeFileSync(
    POOL_FILE,
    JSON.stringify(
      {
        generatedAt: new Date().toISOString(),
        promptVersion: RESEARCH_PROMPT_VERSION,
        notes:
          "Built by prototypes/spin/research/buildPool.ts. Every person resolves to a real dLogos profile and every show to a verified dLogos podcast (lib/spin/pool/shows.json). origin: handwritten = the original hand-checked cards; real = live nominations with real vote counts; researched = written by the research prompt, sources from web search.",
        speakers,
        cards: pool.cards,
      },
      null,
      2
    ) + "\n"
  );
  writeFileSync(
    REPORT_FILE,
    JSON.stringify(
      {
        builtAt: new Date().toISOString(),
        promptVersion: RESEARCH_PROMPT_VERSION,
        totals: { cards: pool.cards.length, speakers: speakers.length, shows: shows.length },
        byOrigin: count((c) => c.origin),
        byLane: count((c) => c.lane),
        byVerdict: count((c) => c.verdict),
        usage,
        droppedLegacyPeople: legacy.droppedPeople,
        dropped,
      },
      null,
      2
    ) + "\n"
  );
  console.log(JSON.stringify({ cards: pool.cards.length, speakers: speakers.length, byOrigin: count((c) => c.origin), byLane: count((c) => c.lane), usage }, null, 2));
}

main().catch((e) => {
  console.error((e as Error).message);
  process.exit(1);
});
