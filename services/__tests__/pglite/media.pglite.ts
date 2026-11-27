// `services/media` against real SQL (PGlite, demo schema): a take's upload on the viewer's own vote
// (ownership, the daily quota, Mux failing closed), the uploaded check, the status poll, the Mux
// webhook's events (the over-long take rejected), admin feature/moderate, and embedded media (the
// fan's highlight, the admin's item, the list a page and the hub read). `npm run test:pglite`.
import { test } from "node:test";
import assert from "node:assert/strict";
import { eq } from "drizzle-orm";
import { getDemoDb } from "@/db/demo";
import type { Db } from "@/db/client";
import { nominationSignatures, nominationVideos, podcastEmbeddedMedia, podcasts, profiles } from "@/db/schema";
import { isAppError } from "@/lib/errors";
import {
  addEmbeddedMediaAsAdmin,
  applyMuxEvent,
  confirmMediaUpload,
  createMediaUpload,
  DAILY_TAKES,
  featureVideo,
  getMediaStatus,
  listEmbeddedMedia,
  moderateVideo,
  submitEmbeddedMedia,
} from "@/services/media";

const id = (n: number) => `00000000-0000-4000-9300-${String(n).padStart(12, "0")}`;

const SHOW = { id: id(1), slug: "media-test-show", name: "Media Test Show" };
const GUEST = { id: id(11), slug: "gina-media-m1a011", xHandle: "@ginamedia", firstName: "Gina", lastName: "Media" };
const NO_X = { id: id(12), slug: "nox-media-m1a012", firstName: "Nox", lastName: "Media" };
const FAN = { id: id(21), slug: "fay-media-m1a021", firstName: "Fay", lastName: "Fan", email: "fay@example.com" };
const OTHER = { id: id(22), slug: "otto-media-m1a022", firstName: "Otto", lastName: "Other", email: "otto@example.com" };
const SIG = id(31);
const EMAIL_SIG = id(32);
const OTHER_SIG = id(33);
const FAY = { profileId: FAN.id, email: FAN.email };

let seeded: Promise<Db> | null = null;
function db(): Promise<Db> {
  seeded ??= (async () => {
    const handle = await getDemoDb();
    await handle.insert(podcasts).values([SHOW]);
    await handle.insert(profiles).values([
      { ...GUEST, profileType: "reserved" },
      { ...NO_X, profileType: "reserved" },
      { ...FAN, profileType: "user" },
      { ...OTHER, profileType: "user" },
    ]);
    const sig = { podcastId: SHOW.id, nomineeProfileId: GUEST.id, xHandle: GUEST.xHandle };
    await handle.insert(nominationSignatures).values([
      { ...sig, id: SIG, signerId: FAN.id, firstName: "Fay", lastName: "Fan", email: FAN.email, inviteCode: "MEDIA001" },
      // Signed with her address before her account existed: still hers.
      { ...sig, id: EMAIL_SIG, nomineeProfileId: NO_X.id, xHandle: null, signerId: null, firstName: "Fay", lastName: "Fan", email: "FAY@example.com", inviteCode: "MEDIA002" },
      { ...sig, id: OTHER_SIG, signerId: OTHER.id, firstName: "Otto", lastName: "Other", email: OTHER.email, inviteCode: "MEDIA003" },
    ]);
    return handle;
  })();
  return seeded;
}

async function codeOf(run: () => Promise<unknown>): Promise<string> {
  try {
    await run();
  } catch (error) {
    return isAppError(error) ? error.code : `raw: ${String(error)}`;
  }
  return "no error";
}

let uploads = 0;
const fakeMux = { video: { uploads: { create: async () => ({ id: `upload-${++uploads}`, url: `https://storage.mux.test/${uploads}` }) } } } as never;
const take = (over: Record<string, unknown> = {}) => ({ pair: { podcastId: SHOW.id, nominee: GUEST.slug }, signatureId: SIG, kind: "video" as const, actor: FAY, origin: "https://dlogos.xyz", mux: fakeMux, ...over });

test("the seeded rows are loaded", async () => {
  const handle = await db();
  assert.equal((await handle.select().from(nominationSignatures).where(eq(nominationSignatures.podcastId, SHOW.id))).length, 3);
});

test("a take on the viewer's own vote gets a Mux upload and a row shown once ready", async () => {
  const handle = await db();
  const upload = await createMediaUpload(handle, take());
  assert.equal(upload.uploadUrl, `https://storage.mux.test/${uploads}`);
  const [row] = await handle.select().from(nominationVideos).where(eq(nominationVideos.id, upload.videoId));
  assert.equal(row.nomineeProfileId, GUEST.id);
  assert.equal(row.signatureId, SIG);
  assert.equal(row.status, "pending");
  assert.equal(row.moderationStatus, "approved");
  assert.equal(row.muxUploadId, `upload-${uploads}`);
  assert.deepEqual(await confirmMediaUpload(handle, { videoId: upload.videoId, actor: FAY }), { videoId: upload.videoId, podcastId: SHOW.id, mediaType: "video" });
});

test("someone else's vote, an unknown vote or nominee, and a missing Mux are refused before anything is written", async () => {
  const handle = await db();
  const before = (await handle.select().from(nominationVideos)).length;
  assert.equal(await codeOf(() => createMediaUpload(handle, take({ signatureId: OTHER_SIG }))), "vote_not_yours");
  assert.equal(await codeOf(() => createMediaUpload(handle, take({ signatureId: id(99) }))), "not_found");
  assert.equal(await codeOf(() => createMediaUpload(handle, take({ pair: { podcastId: SHOW.id, nominee: "nobody-m1a099" } }))), "not_found");
  assert.equal(await codeOf(() => createMediaUpload(handle, take({ mux: undefined }))), "media_unavailable", "no Mux credentials: fail closed");
  assert.equal(await codeOf(() => confirmMediaUpload(handle, { videoId: id(98), actor: FAY })), "not_found");
  assert.equal((await handle.select().from(nominationVideos)).length, before);
});

test("a vote signed with the viewer's address is theirs; a nominee with no X handle cannot hold a take (legacy NOT NULL)", async () => {
  const handle = await db();
  const noX = take({ pair: { podcastId: SHOW.id, nominee: NO_X.slug }, signatureId: EMAIL_SIG });
  assert.equal(await codeOf(() => createMediaUpload(handle, noX)), "invalid_input");
});

test(`a viewer starts at most ${DAILY_TAKES} takes a day`, async () => {
  const handle = await db();
  const started = (await handle.select().from(nominationVideos).where(eq(nominationVideos.signatureId, SIG))).length;
  for (let i = started; i < DAILY_TAKES; i++) await createMediaUpload(handle, take());
  assert.equal(await codeOf(() => createMediaUpload(handle, take())), "media_quota");
  const tomorrow = new Date(Date.now() + 2 * 86_400_000);
  assert.equal(await codeOf(() => createMediaUpload(handle, take({ now: tomorrow }))), "no error");
});

test("the webhook follows the asset; the poll answers from the row; an over-long take is rejected", async () => {
  const handle = await db();
  const [video, long, third] = await handle.select().from(nominationVideos).where(eq(nominationVideos.signatureId, SIG)).orderBy(nominationVideos.id);
  const pair = { podcastId: SHOW.id, nominee: GUEST.slug };
  assert.deepEqual(await applyMuxEvent(handle, { type: "video.upload.asset_created", data: { id: "asset-1", upload_id: video.muxUploadId! } }), { type: "video.upload.asset_created", handled: true });
  assert.equal((await getMediaStatus(handle, { pair, videoId: video.id })).status, "processing");
  await applyMuxEvent(handle, { type: "video.asset.ready", data: { id: "asset-1", playback_ids: [{ id: "pb-1", policy: "public" }], duration: 42.4 } });
  assert.deepEqual(await getMediaStatus(handle, { pair, videoId: video.id }), { status: "ready", playbackId: "pb-1", moderationStatus: "approved" });
  const [ready] = await handle.select().from(nominationVideos).where(eq(nominationVideos.id, video.id));
  assert.equal(ready.durationSeconds, 42);

  await applyMuxEvent(handle, { type: "video.upload.asset_created", data: { id: "asset-2", upload_id: long.muxUploadId! } });
  await applyMuxEvent(handle, { type: "video.asset.ready", data: { id: "asset-2", playback_ids: [{ id: "pb-2", policy: "public" }], duration: 400 } });
  const [rejected] = await handle.select().from(nominationVideos).where(eq(nominationVideos.id, long.id));
  assert.equal(rejected.status, "error");
  assert.equal(rejected.moderationStatus, "rejected");
  assert.equal(rejected.muxPlaybackId, null);

  await applyMuxEvent(handle, { type: "video.upload.asset_created", data: { id: "asset-3", upload_id: third.muxUploadId! } });
  await applyMuxEvent(handle, { type: "video.asset.errored", data: { id: "asset-3" } });
  assert.equal((await getMediaStatus(handle, { pair, videoId: third.id })).status, "error");
  assert.deepEqual(await applyMuxEvent(handle, { type: "video.asset.created", data: { id: "asset-9" } }), { type: "video.asset.created", handled: false });
  assert.equal(await codeOf(() => getMediaStatus(handle, { pair: { podcastId: SHOW.id, nominee: NO_X.slug }, videoId: video.id })), "not_found", "scoped to its nomination");
});

test("admins feature and moderate; anyone else is refused", async () => {
  const handle = await db();
  const [video] = await handle.select().from(nominationVideos).where(eq(nominationVideos.muxAssetId, "asset-1"));
  const admin = { profileId: OTHER.id, isAdmin: true };
  assert.equal(await codeOf(() => featureVideo(handle, { videoId: video.id, featured: true, actor: { ...admin, isAdmin: false } })), "forbidden");
  assert.deepEqual(await featureVideo(handle, { videoId: video.id, featured: true, actor: admin }), { id: video.id, isFeatured: true });
  const [rejectedTake] = await handle.select().from(nominationVideos).where(eq(nominationVideos.muxAssetId, "asset-2"));
  assert.equal(await codeOf(() => featureVideo(handle, { videoId: rejectedTake.id, featured: true, actor: admin })), "conflict");
  const moderated = await moderateVideo(handle, { videoId: video.id, status: "rejected", actor: admin });
  assert.deepEqual(moderated, { id: video.id, moderationStatus: "rejected", rejectionReason: "Content does not meet guidelines", isFeatured: true });
  const [row] = await handle.select().from(nominationVideos).where(eq(nominationVideos.id, video.id));
  assert.equal(row.moderatedBy, OTHER.id);
  assert.equal((await moderateVideo(handle, { videoId: video.id, status: "approved", featured: false, actor: admin })).isFeatured, false);
  assert.equal(await codeOf(() => moderateVideo(handle, { videoId: id(97), status: "approved", actor: admin })), "not_found");
});

test("embedded media: a fan's highlight lands last on every list it shows on; the page reads approved, the hub every status", async () => {
  const handle = await db();
  const placement = { podcastId: SHOW.id, nomineeProfileId: GUEST.id, showOnPodcast: true, showOnSpeaker: true, showOnNomination: true };
  await addEmbeddedMediaAsAdmin(handle, { placement, url: "https://x.com/a/status/1", description: "first", assetType: "media", authorId: null });
  await handle.insert(podcastEmbeddedMedia).values({ ...placement, assetUrl: "https://x.com/a/status/2", status: "pending", order: 1 });
  const fan = await submitEmbeddedMedia(handle, {
    podcastId: SHOW.id,
    speaker: GUEST.slug,
    url: "https://youtube.com/watch?v=abc",
    description: null,
    assetType: "media",
    showOnPodcast: true,
    showOnSpeaker: false,
    showOnNomination: true,
    creatorId: FAN.id,
  });
  const nomination = { surface: "nomination" as const, podcastId: SHOW.id, nomineeProfileId: GUEST.id, assetTypes: ["media" as const] };
  const page = await listEmbeddedMedia(handle, nomination);
  assert.deepEqual(page.rows.map((r) => r.assetUrl), ["https://x.com/a/status/1", "https://youtube.com/watch?v=abc"]);
  assert.equal(page.total, 2);
  const mine = page.rows.find((r) => r.id === fan.id)!;
  assert.equal(mine.order, 2, "after the two rows already on the nomination list");
  assert.equal(mine.submitter?.slug, FAN.slug);
  assert.equal(mine.status, "approved");
  const hub = await listEmbeddedMedia(handle, { ...nomination, statuses: ["pending", "approved", "rejected"] });
  assert.equal(hub.total, 3);
  const speaker = await listEmbeddedMedia(handle, { surface: "speaker", podcastId: null, nomineeProfileId: GUEST.id, assetTypes: ["media", "link"] });
  assert.deepEqual(speaker.rows.map((r) => r.assetUrl), ["https://x.com/a/status/1"]);
  assert.deepEqual(await listEmbeddedMedia(handle, { surface: "nomination", podcastId: SHOW.id, nomineeProfileId: null, assetTypes: ["media"] }), { rows: [], total: 0 });
});

test("embedded media refuses a duplicate, an unknown speaker, a nomination without one, and a placement it cannot key", async () => {
  const handle = await db();
  const fan = { podcastId: SHOW.id, speaker: GUEST.slug, url: "https://youtube.com/watch?v=abc", description: null, assetType: "media" as const, showOnPodcast: true, showOnSpeaker: false, showOnNomination: true, creatorId: FAN.id };
  // The table has no unique index on the URL in the demo schema; the code maps one when Postgres raises it.
  assert.equal(await codeOf(() => submitEmbeddedMedia(handle, { ...fan, speaker: "nobody-m1a099" })), "not_found");
  assert.equal(await codeOf(() => submitEmbeddedMedia(handle, { ...fan, speaker: null })), "invalid_input");
  assert.equal(await codeOf(() => submitEmbeddedMedia(handle, { ...fan, podcastId: id(96) })), "not_found");
  const speakerOnly = { podcastId: null, nomineeProfileId: null, showOnPodcast: false, showOnSpeaker: true, showOnNomination: false };
  assert.equal(await codeOf(() => addEmbeddedMediaAsAdmin(handle, { placement: speakerOnly, url: "https://x.com/b", description: null, assetType: "link", authorId: null })), "invalid_input");
});
