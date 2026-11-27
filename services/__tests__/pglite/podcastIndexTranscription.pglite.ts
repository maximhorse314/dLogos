// services/podcastIndex's transcript writes against real SQL (demo mode's PGlite): the versioned
// replace (`replace_episode_transcript`'s behaviour), the failure stamps and the job's reads.
// `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { asc, eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import { episodeTranscriptSegments, episodes, nominationSignatures, podcasts, profiles } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import {
  getTranscriptEpisode,
  markTranscriptFailed,
  rawTranscriptPath,
  replaceEpisodeTranscript,
  setPipelineFailure,
  storeRawTranscript,
  topNomineeNames,
  type TranscriptSegmentInput,
} from "@/services/podcastIndex";

let seq = 0;
const tag = () => `pi-tr-${process.pid}-${++seq}`;
const isCode = (code: string) => (e: unknown) => isAppError(e) && e.code === code;

async function episode(over: Partial<typeof episodes.$inferInsert> = {}) {
  const db = await getDemoDb();
  const slug = tag();
  const [pod] = await db.insert(podcasts).values({ name: `Show ${slug}`, slug, host: "Joe Rogan" }).returning({ id: podcasts.id });
  const [ep] = await db.insert(episodes).values({ podcastId: pod.id, guid: slug, slug, title: "T", ...over }).returning({ id: episodes.id });
  return { podcastId: pod.id, episodeId: ep.id };
}

const seg = (idx: number, text: string): TranscriptSegmentInput => ({ idx, start_ms: idx * 1000, end_ms: idx * 1000 + 900, speaker: "Speaker 0", speaker_label: "S0", text });
const META = { source: "asr" as const, vendor: "deepgram:nova-3", hash: "h1", rawPath: "p/e/v1.json.gz" };

async function state(episodeId: string) {
  const db = await getDemoDb();
  const [row] = await db
    .select({
      status: episodes.transcriptStatus,
      source: episodes.transcriptSource,
      vendor: episodes.transcriptVendor,
      version: episodes.transcriptVersion,
      hash: episodes.transcriptHash,
      rawPath: episodes.transcriptRawPath,
      transcribedAt: episodes.transcribedAt,
      failure: episodes.pipelineFailure,
    })
    .from(episodes)
    .where(eq(episodes.id, episodeId));
  const segments = await db
    .select({ idx: episodeTranscriptSegments.idx, text: episodeTranscriptSegments.text, label: episodeTranscriptSegments.speakerLabel, speaker: episodeTranscriptSegments.speaker })
    .from(episodeTranscriptSegments)
    .where(eq(episodeTranscriptSegments.episodeId, episodeId))
    .orderBy(asc(episodeTranscriptSegments.idx));
  return { ...row, segments };
}

test("the replace writes version 1: segments with their labels, the episode ready and stamped, the failure cleared", async () => {
  const db = await getDemoDb();
  const { episodeId } = await episode({ pipelineFailure: "budget_exhausted", transcriptStatus: "queued" });
  assert.deepEqual(await replaceEpisodeTranscript(db, { episodeId, version: 1, segments: [seg(0, "hello"), seg(1, "world")], meta: META }), { version: 1 });
  const s = await state(episodeId);
  assert.deepEqual([s.status, s.source, s.vendor, s.version, s.hash, s.rawPath, s.failure], ["ready", "asr", "deepgram:nova-3", 1, "h1", "p/e/v1.json.gz", null]);
  assert.ok(s.transcribedAt);
  assert.deepEqual(s.segments, [
    { idx: 0, text: "hello", label: "S0", speaker: "Speaker 0" },
    { idx: 1, text: "world", label: "S0", speaker: "Speaker 0" },
  ]);
});

test("a second version replaces the segments, never appends", async () => {
  const db = await getDemoDb();
  const { episodeId } = await episode();
  await replaceEpisodeTranscript(db, { episodeId, version: 1, segments: [seg(0, "a"), seg(1, "b"), seg(2, "c")], meta: META });
  await replaceEpisodeTranscript(db, { episodeId, version: 2, segments: [seg(0, "only")], meta: { ...META, source: "rss", vendor: "feed", hash: "h2", rawPath: "p/e/v2.json.gz" } });
  const s = await state(episodeId);
  assert.deepEqual(s.segments.map((x) => x.text), ["only"]);
  assert.deepEqual([s.version, s.source, s.hash], [2, "rss", "h2"]);
});

test("a version that is not the next one is a conflict and changes nothing", async () => {
  const db = await getDemoDb();
  const { episodeId } = await episode();
  await replaceEpisodeTranscript(db, { episodeId, version: 1, segments: [seg(0, "kept")], meta: META });
  for (const version of [1, 3, 0]) {
    await assert.rejects(replaceEpisodeTranscript(db, { episodeId, version, segments: [seg(0, "lost")], meta: { ...META, hash: "x" } }), isCode("conflict"));
  }
  // The version is checked before the segments, as the SQL did.
  await assert.rejects(replaceEpisodeTranscript(db, { episodeId, version: 5, segments: [], meta: META }), isCode("conflict"));
  const s = await state(episodeId);
  assert.deepEqual([s.version, s.hash, s.segments.map((x) => x.text)], [1, "h1", ["kept"]]);
});

test("an empty transcript is refused and the stored one stays; an unknown episode is episode_not_found", async () => {
  const db = await getDemoDb();
  const { episodeId } = await episode();
  await replaceEpisodeTranscript(db, { episodeId, version: 1, segments: [seg(0, "kept")], meta: META });
  await assert.rejects(replaceEpisodeTranscript(db, { episodeId, version: 2, segments: [], meta: META }), isCode("invalid_input"));
  const s = await state(episodeId);
  assert.deepEqual([s.version, s.segments.length], [1, 1]);
  await assert.rejects(replaceEpisodeTranscript(db, { episodeId: "00000000-0000-4000-8000-000000000000", version: 1, segments: [seg(0, "x")], meta: META }), isCode("episode_not_found"));
});

test("a long transcript is written whole (chunked inserts)", async () => {
  const db = await getDemoDb();
  const { episodeId } = await episode();
  const many = Array.from({ length: 2500 }, (_, i) => seg(i, `t${i}`));
  await replaceEpisodeTranscript(db, { episodeId, version: 1, segments: many, meta: META });
  assert.equal((await state(episodeId)).segments.length, 2500);
});

test("failure stamps: a budget wait keeps the status; a final failure fails it unless a transcript is ready", async () => {
  const db = await getDemoDb();
  const queued = await episode({ transcriptStatus: "queued" });
  await setPipelineFailure(db, { episodeId: queued.episodeId, code: "budget_exhausted" });
  let s = await state(queued.episodeId);
  assert.deepEqual([s.status, s.failure], ["queued", "budget_exhausted"]);
  await markTranscriptFailed(db, { episodeId: queued.episodeId, code: "no_audio" });
  s = await state(queued.episodeId);
  assert.deepEqual([s.status, s.failure], ["failed", "no_audio"]);

  const ready = await episode();
  await replaceEpisodeTranscript(db, { episodeId: ready.episodeId, version: 1, segments: [seg(0, "x")], meta: META });
  await markTranscriptFailed(db, { episodeId: ready.episodeId, code: "vendor_failed" });
  s = await state(ready.episodeId);
  assert.deepEqual([s.status, s.failure], ["ready", "vendor_failed"]);
});

test("the job's reads: the episode with its show, and the show's most-voted nominees by full name", async () => {
  const db = await getDemoDb();
  const { podcastId, episodeId } = await episode({ audioUrl: "https://a.test/1.mp3", transcriptUrl: "https://t.test/1.vtt", transcriptMime: "text/vtt" });
  const ep = await getTranscriptEpisode(db, { episodeId });
  assert.deepEqual(
    { ...ep, id: undefined, podcast_id: undefined },
    {
      id: undefined,
      podcast_id: undefined,
      title: "T",
      description: null,
      audio_url: "https://a.test/1.mp3",
      transcript_url: "https://t.test/1.vtt",
      transcript_mime: "text/vtt",
      transcript_version: 0,
      transcript_status: "none",
      transcribed_at: null,
      podcast_name: (await db.select({ name: podcasts.name }).from(podcasts).where(eq(podcasts.id, podcastId)))[0].name,
      podcast_host: "Joe Rogan",
    },
  );
  assert.equal(ep?.podcast_id, podcastId);
  assert.equal(await getTranscriptEpisode(db, { episodeId: "00000000-0000-4000-8000-000000000000" }), null);

  const person = async (first: string, last: string | null) => {
    const slug = tag();
    const [row] = await db.insert(profiles).values({ slug, email: `${slug}@test.invalid`, firstName: first, lastName: last }).returning({ id: profiles.id });
    return row.id;
  };
  const mel = await person("Mel", "Gibson");
  const saylor = await person("Michael", "Saylor");
  const mononym = await person("Plato", null);
  const vote = (nomineeProfileId: string) =>
    db.insert(nominationSignatures).values({ podcastId, nomineeProfileId, email: `${tag()}@test.invalid`, firstName: "F", lastName: "L" } as typeof nominationSignatures.$inferInsert);
  await vote(saylor);
  await vote(mel);
  await vote(saylor);
  await vote(mononym);
  assert.deepEqual(await topNomineeNames(db, { podcastId }), ["Michael Saylor", "Mel Gibson"]);
});

test("the raw transcript's path is versioned, and it uploads through the Storage door", async () => {
  assert.equal(rawTranscriptPath("pod", "ep", 3), "pod/ep/v3.json.gz");
  const prior = process.env.DEMO_MODE;
  process.env.DEMO_MODE = "1"; // the demo Storage fake accepts the upload
  try {
    await storeRawTranscript(await getDemoDb(), { path: "pod/ep/v1.json.gz", raw: { a: 1 } });
  } finally {
    if (prior === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = prior;
  }
});
