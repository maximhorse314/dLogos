import { and, count, desc, eq, gte, or, sql } from "drizzle-orm";
import type Mux from "@mux/mux-node";
import type { Db } from "@/db/client";
import { countOf, jsonObject, rowColumns, type IdRef } from "@/db/bundle";
import { campaignVideos, nominationSignatures as ns, nominationVideos as nv, podcasts, profiles } from "@/db/schema";
import { AppError, logEvent } from "@/lib/errors";
import { resolvePerson } from "@/services/profiles";
import { getMux, hasMux, MAX_MEDIA_SECONDS, uploadSettings } from "./mux";
import type { MediaActor, MediaStatus, MediaType, MediaUpload, MuxEvent, PairRef, VideoModerationStatus, VideoStatus } from "./types";

/**
 * NOMINATION VIDEOS AND VOICE: a fan's recorded take on their own vote. The bytes go straight from
 * the browser to Mux (a direct-upload URL minted here); our functions only mint, record and follow
 * the asset. A take is shown once Mux says it is ready (the signed webhook, or the uploader's poll
 * reading Mux), unless it runs over `MAX_MEDIA_SECONDS`.
 */

/**
 * THE FEATURED VIDEOS LIST (builder, `db/bundle.ts`): a nomination's approved, ready takes, featured
 * first then newest, the first `limit`, each with its voter under `nomination_signatures` (redacted
 * like the supporters: a private vote is "Anonymous", no names, no face).
 */
export function nominationVideosQuery(db: Db, { pair, limit }: { pair: { podcastId: IdRef; nomineeProfileId: IdRef }; limit: number }) {
  const where = and(eq(nv.podcastId, pair.podcastId), eq(nv.nomineeProfileId, pair.nomineeProfileId), eq(nv.moderationStatus, "approved"), eq(nv.status, "ready"));
  const page = db.select({ id: nv.id, featured: nv.isFeatured, at: nv.createdAt }).from(nv).where(where).orderBy(desc(nv.isFeatured), desc(nv.createdAt)).limit(limit).as("page");
  const order = [desc(page.featured), desc(page.at)];
  const open = sql`${ns.isPublic} is true`;
  const row = jsonObject({
    id: nv.id,
    podcast_id: nv.podcastId,
    x_handle: nv.xHandle,
    signature_id: nv.signatureId,
    media_type: nv.mediaType,
    mux_playback_id: nv.muxPlaybackId,
    status: nv.status,
    duration_seconds: nv.durationSeconds,
    thumbnail_url: nv.thumbnailUrl,
    is_featured: nv.isFeatured,
    created_at: nv.createdAt,
    nomination_signatures: sql`case when ${ns.id} is not null then ${jsonObject({
      display_name: sql`case when ${open} then ${ns.displayName} else 'Anonymous' end`,
      is_public: ns.isPublic,
      first_name: sql`case when ${open} then ${ns.firstName} end`,
      last_name: sql`case when ${open} then ${ns.lastName} end`,
      signer: sql`case when ${open} and ${profiles.id} is not null then ${jsonObject({ id: profiles.id, image_url: profiles.imageUrl })} end`,
    })} end`,
  });
  return db
    .select(rowColumns(row, order, countOf(nv, where)))
    .from(page)
    .innerJoin(nv, eq(nv.id, page.id))
    .leftJoin(ns, eq(ns.id, nv.signatureId))
    .leftJoin(profiles, eq(profiles.id, ns.signerId))
    .orderBy(...order);
}

/** Takes one viewer may start in a day (counted over their signatures' videos). */
export const DAILY_TAKES = 10;
const DAY_MS = 86_400_000;
const TOO_LONG = `Longer than ${MAX_MEDIA_SECONDS} seconds`;

const nowIso = () => new Date().toISOString();

async function resolvePair(db: Db, pair: PairRef): Promise<{ podcastId: string; nomineeProfileId: string; nomineeXHandle: string | null }> {
  const [nominee, [podcast]] = await Promise.all([
    resolvePerson(db, pair.nominee),
    db.select({ id: podcasts.id }).from(podcasts).where(eq(podcasts.id, pair.podcastId)).limit(1),
  ]);
  if (!nominee || !podcast) throw new AppError("not_found", { details: { reason: !podcast ? "podcast" : "nominee" } });
  return { podcastId: podcast.id, nomineeProfileId: nominee.id, nomineeXHandle: nominee.x_handle };
}

/** The viewer's signatures: theirs by profile, or signed with their address before the account existed. */
const ownedBy = (actor: MediaActor) => or(eq(ns.signerId, actor.profileId), sql`lower(${ns.email}) = ${actor.email.toLowerCase()}`)!;

/**
 * A take's upload: the viewer's own signature on this nomination gets a `nomination_videos` row and
 * a Mux direct-upload URL for `origin`. Refused when the signature is someone else's
 * (`vote_not_yours`), when the viewer started `DAILY_TAKES` takes in the last day (`media_quota`), and
 * fails closed without Mux (`media_unavailable`).
 */
export async function createMediaUpload(
  db: Db,
  input: { pair: PairRef; signatureId: string; kind: MediaType; actor: MediaActor; origin: string; now?: Date; mux?: Pick<Mux, "video"> },
): Promise<MediaUpload> {
  const pair = await resolvePair(db, input.pair);
  const [signature] = await db
    .select({ id: ns.id, signerId: ns.signerId, email: ns.email })
    .from(ns)
    .where(and(eq(ns.id, input.signatureId), eq(ns.podcastId, pair.podcastId), eq(ns.nomineeProfileId, pair.nomineeProfileId)))
    .limit(1);
  if (!signature) throw new AppError("not_found", { details: { reason: "signature" } });
  const mine = signature.signerId === input.actor.profileId || (signature.email ?? "").toLowerCase() === input.actor.email.toLowerCase();
  if (!mine) throw new AppError("vote_not_yours");

  const since = new Date((input.now ?? new Date()).getTime() - DAY_MS).toISOString();
  const [started] = await db
    .select({ n: count() })
    .from(nv)
    .innerJoin(ns, eq(ns.id, nv.signatureId))
    .where(and(ownedBy(input.actor), gte(nv.createdAt, since)));
  if ((started?.n ?? 0) >= DAILY_TAKES) throw new AppError("media_quota", { details: { limit: DAILY_TAKES } });

  if (!pair.nomineeXHandle) throw new AppError("invalid_input", { details: { reason: "nominee_without_x_handle" } });
  const upload = await (input.mux ?? (await getMux())).video.uploads.create(uploadSettings(input.origin));
  const [video] = await db
    .insert(nv)
    .values({
      podcastId: pair.podcastId,
      nomineeProfileId: pair.nomineeProfileId,
      // Legacy column (NOT NULL), kept in step with the profile by its sync trigger.
      xHandle: pair.nomineeXHandle,
      signatureId: signature.id,
      muxUploadId: upload.id,
      mediaType: input.kind,
      status: "pending",
      // Shown as soon as Mux marks it ready; moderation is a later, admin-only step.
      moderationStatus: "approved",
    })
    .returning({ id: nv.id });
  return { videoId: video.id, uploadUrl: upload.url };
}

/**
 * The browser finished sending a take's bytes to Mux: the take is the viewer's own (its signature
 * is theirs), so the upload counts as theirs. Answers what the uploaded event states.
 */
export async function confirmMediaUpload(db: Db, input: { videoId: string; actor: MediaActor }): Promise<{ videoId: string; podcastId: string; mediaType: MediaType }> {
  const [video] = await db
    .select({ id: nv.id, podcastId: nv.podcastId, mediaType: nv.mediaType })
    .from(nv)
    .innerJoin(ns, eq(ns.id, nv.signatureId))
    .where(and(eq(nv.id, input.videoId), ownedBy(input.actor)))
    .limit(1);
  if (!video) throw new AppError("not_found", { details: { reason: "video" } });
  return { videoId: video.id, podcastId: video.podcastId, mediaType: (video.mediaType ?? "video") as MediaType };
}

type VideoRow = {
  id: string;
  status: string | null;
  muxUploadId: string | null;
  muxAssetId: string | null;
  muxPlaybackId: string | null;
  moderationStatus: string | null;
};

const statusOf = (row: Pick<VideoRow, "status" | "muxPlaybackId" | "moderationStatus">): MediaStatus => ({
  status: (row.status ?? "pending") as VideoStatus,
  playbackId: row.muxPlaybackId,
  moderationStatus: (row.moderationStatus ?? "pending") as VideoModerationStatus,
});

interface ReadyPatch {
  status: VideoStatus;
  muxPlaybackId: string | null;
  durationSeconds: number | null;
  updatedAt: string;
  moderationStatus?: VideoModerationStatus;
  rejectionReason?: string;
}

/** The ready asset's columns, or a take over the cap rejected (and its Mux asset deleted). */
async function readyPatch(assetId: string, playbackId: string | null, duration: number | null | undefined): Promise<ReadyPatch> {
  const seconds = duration ? Math.round(duration) : null;
  if (seconds !== null && seconds > MAX_MEDIA_SECONDS) {
    if (hasMux()) {
      await (await getMux()).video.assets
        .delete(assetId)
        .catch((error: unknown) => logEvent("warn", "[media] deleting an over-long asset failed", { assetId, error }));
    }
    return { status: "error", muxPlaybackId: null, moderationStatus: "rejected", rejectionReason: TOO_LONG, durationSeconds: seconds, updatedAt: nowIso() };
  }
  return { status: "ready", muxPlaybackId: playbackId, durationSeconds: seconds, updatedAt: nowIso() };
}

/** Reads the take's upload and asset on Mux and writes what changed back to its row. */
async function syncFromMux(db: Db, row: VideoRow): Promise<MediaStatus> {
  const mux = await getMux();
  let assetId = row.muxAssetId;
  if (!assetId && row.muxUploadId) {
    assetId = (await mux.video.uploads.retrieve(row.muxUploadId)).asset_id ?? null;
    if (assetId) await db.update(nv).set({ muxAssetId: assetId, status: "processing", updatedAt: nowIso() }).where(eq(nv.id, row.id));
  }
  if (!assetId) return statusOf(row);
  const asset = await mux.video.assets.retrieve(assetId);
  if (asset.status === "ready") {
    const playbackId = asset.playback_ids?.find((p) => p.policy === "public")?.id ?? null;
    const patch = await readyPatch(assetId, playbackId, asset.duration);
    await db.update(nv).set(patch).where(eq(nv.id, row.id));
    return statusOf({ status: patch.status, muxPlaybackId: patch.muxPlaybackId, moderationStatus: patch.moderationStatus ?? row.moderationStatus });
  }
  if (asset.status === "errored") {
    await db.update(nv).set({ status: "error", updatedAt: nowIso() }).where(eq(nv.id, row.id));
    return statusOf({ ...row, status: "error", muxPlaybackId: null });
  }
  return statusOf({ ...row, status: "processing", muxPlaybackId: null });
}

/**
 * The uploader's poll while Mux processes their take. A finished take answers from its row; an
 * unfinished one is read from Mux and written back (so a take still lands where the webhook cannot
 * reach, such as local dev). A Mux failure answers the row as it stands.
 */
export async function getMediaStatus(db: Db, input: { pair: PairRef; videoId: string }): Promise<MediaStatus> {
  const nominee = await resolvePerson(db, input.pair.nominee);
  if (!nominee) throw new AppError("not_found", { details: { reason: "nominee" } });
  const [row] = await db
    .select({ id: nv.id, status: nv.status, muxUploadId: nv.muxUploadId, muxAssetId: nv.muxAssetId, muxPlaybackId: nv.muxPlaybackId, moderationStatus: nv.moderationStatus })
    .from(nv)
    .where(and(eq(nv.id, input.videoId), eq(nv.podcastId, input.pair.podcastId), eq(nv.nomineeProfileId, nominee.id)))
    .limit(1);
  if (!row) throw new AppError("not_found", { details: { reason: "video" } });
  if (row.status === "ready" || row.status === "error" || !hasMux()) return statusOf(row);
  try {
    return await syncFromMux(db, row);
  } catch (error) {
    logEvent("warn", "[media] reading the take's status from Mux failed", { videoId: row.id, error });
    return statusOf(row);
  }
}

/**
 * A signed Mux webhook event, applied to both video tables (Mux upload and asset ids are global, so
 * a campaign video and a nomination video never share one). A take over the cap is rejected and its
 * asset deleted. Unknown events are acknowledged and ignored.
 */
export async function applyMuxEvent(db: Db, event: MuxEvent): Promise<{ type: string; handled: boolean }> {
  const { data } = event;
  if (event.type === "video.upload.asset_created") {
    if (!data.upload_id || !data.id) return { type: event.type, handled: false };
    const patch = { muxAssetId: data.id, status: "processing", updatedAt: nowIso() };
    await db.update(campaignVideos).set(patch).where(eq(campaignVideos.muxUploadId, data.upload_id));
    await db.update(nv).set(patch).where(eq(nv.muxUploadId, data.upload_id));
    return { type: event.type, handled: true };
  }
  if (event.type === "video.asset.ready") {
    if (!data.id) return { type: event.type, handled: false };
    const playbackId = data.playback_ids?.find((p) => p.policy === "public")?.id ?? null;
    const duration = data.duration ? Math.round(data.duration) : null;
    await db.update(campaignVideos).set({ muxPlaybackId: playbackId, status: "ready", durationSeconds: duration, updatedAt: nowIso() }).where(eq(campaignVideos.muxAssetId, data.id));
    await db.update(nv).set(await readyPatch(data.id, playbackId, data.duration)).where(eq(nv.muxAssetId, data.id));
    return { type: event.type, handled: true };
  }
  if (event.type === "video.asset.errored") {
    if (!data.id) return { type: event.type, handled: false };
    logEvent("warn", "[media] Mux asset errored", { assetId: data.id, errors: data.errors });
    const patch = { status: "error", updatedAt: nowIso() };
    await db.update(campaignVideos).set(patch).where(eq(campaignVideos.muxAssetId, data.id));
    await db.update(nv).set(patch).where(eq(nv.muxAssetId, data.id));
    return { type: event.type, handled: true };
  }
  return { type: event.type, handled: false };
}

/** An admin act on a video: only a dLogos admin (the hub's `auth: "admin"`) may take one. */
function assertAdmin(actor: { profileId: string; isAdmin: boolean }) {
  if (!actor.isAdmin) throw new AppError("forbidden");
}

/** Feature or unfeature a ready, approved video (admin). */
export async function featureVideo(
  db: Db,
  input: { videoId: string; featured: boolean; actor: { profileId: string; isAdmin: boolean } },
): Promise<{ id: string; isFeatured: boolean }> {
  assertAdmin(input.actor);
  const [video] = await db.select({ id: nv.id, status: nv.status, moderationStatus: nv.moderationStatus }).from(nv).where(eq(nv.id, input.videoId)).limit(1);
  if (!video) throw new AppError("not_found", { details: { reason: "video" } });
  if (video.status !== "ready" || video.moderationStatus !== "approved") throw new AppError("conflict", { details: { reason: "not_ready_or_approved" } });
  await db.update(nv).set({ isFeatured: input.featured, updatedAt: nowIso() }).where(eq(nv.id, video.id));
  return { id: video.id, isFeatured: input.featured };
}

/** Approve or reject a video (admin); a rejection carries its reason, an approval may feature it. */
export async function moderateVideo(
  db: Db,
  input: { videoId: string; status: "approved" | "rejected"; reason?: string | null; featured?: boolean; actor: { profileId: string; isAdmin: boolean } },
): Promise<{ id: string; moderationStatus: VideoModerationStatus; rejectionReason: string | null; isFeatured: boolean }> {
  assertAdmin(input.actor);
  const at = nowIso();
  const [row] = await db
    .update(nv)
    .set({
      moderationStatus: input.status,
      moderatedBy: input.actor.profileId,
      moderatedAt: at,
      updatedAt: at,
      rejectionReason: input.status === "rejected" ? input.reason?.trim() || "Content does not meet guidelines" : null,
      ...(input.status === "approved" && input.featured !== undefined ? { isFeatured: input.featured } : {}),
    })
    .where(eq(nv.id, input.videoId))
    .returning({ id: nv.id, moderationStatus: nv.moderationStatus, rejectionReason: nv.rejectionReason, isFeatured: nv.isFeatured });
  if (!row) throw new AppError("not_found", { details: { reason: "video" } });
  return { id: row.id, moderationStatus: row.moderationStatus as VideoModerationStatus, rejectionReason: row.rejectionReason, isFeatured: !!row.isFeatured };
}
