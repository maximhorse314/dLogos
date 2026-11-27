// Demo handler for get_podcast_activity_feed (see
// supabase/migrations/20260917100000_get_podcast_activity_feed.sql), which
// replaces assemblePodcastActivity()'s old six-PostgREST-round-trip version
// with one function call.
//
// Shape-faithful, math-approximate: the real function's round-robin
// interleave across vote/topic/video types is approximated here by a single
// merge-and-sort-by-recency. No consumer depends on the interleave order,
// only on the PodcastActivity shape (id/type/actor/target/detail/created_at),
// so this is enough.
import type { DemoStore, Row } from "../../store";
import type { RpcHandler } from "./registry";
import { eq, atLower } from "./helpers";

type Args = Record<string, unknown>;

function displayName(row: Row | undefined, fallbackHandle?: unknown): string {
  if (row) {
    if (row.first_name && row.last_name) return `${row.first_name} ${row.last_name}`;
    if (row.first_name) return String(row.first_name);
    if (row.username) return String(row.username);
    if (row.x_handle) return `@${String(row.x_handle).replace(/^@/, "")}`;
  }
  if (fallbackHandle) return `@${String(fallbackHandle).replace(/^@/, "")}`;
  return "A guest";
}

function findByIdOrHandle(
  profiles: Row[],
  id: unknown,
  handle: unknown,
): Row | undefined {
  if (id) return profiles.find((p) => eq(p.id, id));
  if (handle) return profiles.find((p) => atLower(p.x_handle) === atLower(handle));
  return undefined;
}

export const getPodcastActivityFeed: RpcHandler = (store: DemoStore, rawArgs) => {
  const args = rawArgs as Args;

  const podcast = args.p_podcast_id
    ? store.table("podcasts").find((p) => eq(p.id, args.p_podcast_id))
    : args.p_podcast_slug
      ? store.table("podcasts").find((p) => eq(p.slug, args.p_podcast_slug))
      : undefined;
  if (!podcast) return { activities: [] };

  const nomineeId = args.p_nominee_profile_id
    ? args.p_nominee_profile_id
    : args.p_nominee_slug
      ? store.table("profiles").find((p) => eq(p.slug, args.p_nominee_slug))?.id
      : undefined;
  const handle = !nomineeId ? atLower(args.p_nominee_x_handle) : null;

  const matches = (rowNomineeId: unknown, rowHandle: unknown): boolean => {
    if (nomineeId) return eq(rowNomineeId, nomineeId);
    if (handle) return atLower(rowHandle) === handle;
    return true;
  };

  const profiles = store.table("profiles");
  const limit = Math.min(Number(args.p_limit ?? 30), 100);

  const sigs = store
    .table("nomination_signatures")
    .filter((s) => eq(s.podcast_id, podcast.id) && matches(s.nominee_profile_id, s.x_handle))
    .map((s) => {
      const signer = s.signer_id ? profiles.find((p) => eq(p.id, s.signer_id)) : undefined;
      const nominee = findByIdOrHandle(profiles, s.nominee_profile_id, s.x_handle);
      return {
        id: String(s.id),
        type: "vote" as const,
        actor: {
          name:
            s.is_public && (s.display_name || s.first_name)
              ? String(s.display_name || s.first_name)
              : displayName(signer),
          image_url: signer?.image_url ?? null,
          x_handle: signer?.x_handle ?? null,
        },
        target: {
          name: displayName(nominee, s.x_handle),
          image_url: nominee?.image_url ?? null,
          x_handle: s.x_handle ?? null,
        },
        detail: (s.comment as string | undefined) ?? undefined,
        created_at: String(s.created_at),
      };
    });

  const topics = store
    .table("topics")
    .filter(
      (t) =>
        eq(t.podcast_id, podcast.id) &&
        t.source !== "ai" &&
        matches(t.speaker_profile_id, t.speaker_x_handle),
    )
    .map((t) => {
      const creator = t.creator_id ? profiles.find((p) => eq(p.id, t.creator_id)) : undefined;
      const speaker = findByIdOrHandle(profiles, t.speaker_profile_id, t.speaker_x_handle);
      const activityType: "topic" | "question" = t.type === "question" ? "question" : "topic";
      return {
        id: String(t.id),
        type: activityType,
        actor: {
          name: displayName(creator),
          image_url: creator?.image_url ?? null,
          x_handle: creator?.x_handle ?? null,
        },
        target: {
          name: displayName(speaker, t.speaker_x_handle),
          image_url: speaker?.image_url ?? null,
          x_handle: (t.speaker_x_handle as string | undefined) ?? null,
        },
        detail: (t.title as string | undefined) ?? undefined,
        created_at: String(t.created_at),
      };
    });

  const videos = store
    .table("nomination_videos")
    .filter(
      (v) =>
        eq(v.podcast_id, podcast.id) &&
        eq(v.status, "ready") &&
        eq(v.moderation_status, "approved") &&
        matches(v.nominee_profile_id, v.x_handle),
    )
    .map((v) => {
      const sig = v.signature_id
        ? store.table("nomination_signatures").find((s) => eq(s.id, v.signature_id))
        : undefined;
      const signer = sig?.signer_id ? profiles.find((p) => eq(p.id, sig.signer_id)) : undefined;
      const nominee = findByIdOrHandle(profiles, v.nominee_profile_id, v.x_handle);
      return {
        id: `video-${v.id}`,
        type: "video_testimonial" as const,
        actor: {
          name:
            sig?.is_public && (sig.display_name || sig.first_name)
              ? String(sig.display_name || sig.first_name)
              : displayName(signer),
          image_url: signer?.image_url ?? null,
          x_handle: signer?.x_handle ?? null,
        },
        target: {
          name: displayName(nominee, v.x_handle),
          image_url: nominee?.image_url ?? null,
          x_handle: (v.x_handle as string | undefined) ?? null,
        },
        detail: `Shared a ${v.media_type === "audio" ? "audio" : "video"} testimonial`,
        created_at: String(v.created_at),
      };
    });

  const activities = [...sigs, ...topics, ...videos]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);

  return { activities };
};

/**
 * get_user_activity_feed: a profile's own activity, newest first, paged, every row carrying the
 * total as `total_count`. The demo serves the rows it has: the profile's votes
 * (`podcast_nomination_vote`, with the show and the nominee) and its podcast follows
 * (`podcast_favorite`). Petition activity is out of scope with petitions.
 */
export const getUserActivityFeed: RpcHandler = (store: DemoStore, rawArgs) => {
  const args = rawArgs as Args;
  const userId = args.user_id;
  const perPage = Math.max(1, Number(args.items_per_page ?? 10));
  const page = Math.max(1, Number(args.current_page ?? 1));
  const podcasts = store.table("podcasts");
  const profiles = store.table("profiles");
  const show = (id: unknown) => podcasts.find((p) => eq(p.id, id));
  const showFields = (p: Row | undefined) => ({ podcast_title: p?.name ?? null, podcast_slug: p?.slug ?? null, podcast_image_url: p?.image_url ?? null });

  const votes = store
    .table("nomination_signatures")
    .filter((s) => eq(s.signer_id, userId))
    .map((s) => {
      const nominee = profiles.find((p) => eq(p.id, s.nominee_profile_id));
      return {
        activity_id: s.id,
        activity_type: "podcast_nomination_vote",
        activity_timestamp: s.created_at,
        ...showFields(show(s.podcast_id)),
        nominee_first_name: nominee?.first_name ?? null,
        nominee_last_name: nominee?.last_name ?? null,
        nominee_username: nominee?.username ?? null,
        nominee_x_handle: nominee?.x_handle ?? s.x_handle ?? null,
        nominee_image_url: nominee?.image_url ?? null,
        comment: s.comment ?? null,
      };
    });
  const follows = store
    .table("podcast_favorites")
    .filter((f) => eq(f.profile_id, userId))
    .map((f) => ({ activity_id: f.id, activity_type: "podcast_favorite", activity_timestamp: f.created_at, ...showFields(show(f.podcast_id)) }));

  const all = [...votes, ...follows].sort((a, b) => String(b.activity_timestamp).localeCompare(String(a.activity_timestamp)));
  return all.slice((page - 1) * perPage, page * perPage).map((row) => ({ ...row, total_count: all.length }));
};
