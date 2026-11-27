import type { ActivityRow } from "@/services/discovery";
import type { GlobalActivity, PodcastActivity } from "@/lib/activity/types";
import type { KOLActivity, UserActivity, UserIdentity } from "@/interfaces/petition";
import { imageUrlOr } from "@/lib/images/renderable";

/**
 * The activity core's rows (`services/discovery` `listActivity` and its feeds) in the shapes the
 * existing feed components render: the activity dialog (`GlobalActivity`), a show's or a
 * nomination's feed (`PodcastActivity`), a fan's own feed (`UserActivity`) and the feed around a
 * speaker (`KOLActivity`). Projections only: which rows a feed holds is the service's.
 */

const at = (handle: string | null | undefined) => (handle ? `@${handle}` : null);
const actorName = (row: ActivityRow) => row.actor.name ?? "A supporter";
const nomineeName = (row: ActivityRow, fallback: string) => row.nominee?.name ?? at(row.nominee?.xHandle) ?? fallback;

export function toGlobalActivity(row: ActivityRow): GlobalActivity {
  return {
    id: row.id,
    type: row.kind === "question" ? "question" : row.kind === "topic" ? "topic" : "vote",
    actor: { name: actorName(row), image_url: row.actor.imageUrl, x_handle: row.actor.xHandle },
    target: row.nominee ? nomineeName(row, "a guest") : null,
    target_handle: row.nominee?.xHandle || null,
    podcast_name: row.podcast?.name ?? null,
    podcast_slug: row.podcast?.slug ?? null,
    detail: row.kind === "vote" ? row.detail : (row.topic?.title ?? row.detail),
    created_at: row.createdAt,
  };
}

export function toPodcastActivity(row: ActivityRow): PodcastActivity {
  const video = row.kind === "video";
  return {
    id: video ? `video-${row.id}` : row.id,
    type: video ? "video_testimonial" : row.kind === "question" ? "question" : row.kind === "topic" ? "topic" : "vote",
    actor: { name: actorName(row), image_url: row.actor.imageUrl, x_handle: at(row.actor.xHandle) },
    target: { name: nomineeName(row, "A guest"), image_url: row.nominee?.imageUrl ?? null, x_handle: at(row.nominee?.xHandle) },
    detail: video ? `Shared a ${row.mediaType === "audio" ? "audio" : "video"} testimonial` : ((row.kind === "vote" ? row.detail : row.topic?.title) ?? undefined),
    created_at: row.createdAt,
  };
}

function nomineeIdentity(row: ActivityRow): UserIdentity | undefined {
  if (!row.nominee) return undefined;
  const [first, ...rest] = (row.nominee.name ?? "").split(" ");
  return { first_name: first || undefined, last_name: rest.join(" ") || undefined, slug: row.nominee.slug ?? undefined, x_handle: at(row.nominee.xHandle) ?? undefined, image_url: row.nominee.imageUrl ?? undefined };
}

function actorIdentity(row: ActivityRow): UserIdentity {
  return { first_name: row.actor.name ?? undefined, username: row.actor.username ?? undefined, x_handle: at(row.actor.xHandle) ?? undefined, image_url: row.actor.imageUrl ?? undefined };
}

const podcastFields = (row: ActivityRow) => ({
  podcast_name: row.podcast?.name ?? "",
  podcast_slug: row.podcast?.slug ?? "",
  podcast_image_url: imageUrlOr(row.podcast?.imageUrl),
});

const topicFields = (row: ActivityRow) => ({
  topic_id: row.topic?.id ?? "",
  topic_title: row.topic?.title ?? "",
  topic_type: row.topic?.type === "question" ? ("question" as const) : ("statement" as const),
});

/** A fan's own feed row, by its legacy activity type. */
export function toUserActivity(row: ActivityRow): UserActivity {
  const base = { activity_id: row.id, activity_timestamp: row.createdAt };
  switch (row.kind) {
    case "vote":
      return { ...base, activity_type: "podcast_nomination_vote", ...podcastFields(row), nominee: nomineeIdentity(row) ?? {}, comment: row.detail ?? undefined };
    case "topic":
    case "question":
      return { ...base, activity_type: "topic_creation", ...topicFields(row), ...podcastFields(row), nominee: nomineeIdentity(row) };
    case "topic_upvote":
      return { ...base, activity_type: "topic_upvote", ...topicFields(row), ...podcastFields(row), nominee: nomineeIdentity(row) };
    case "topic_comment":
      return { ...base, activity_type: "topic_comment", ...topicFields(row), ...podcastFields(row), nominee: nomineeIdentity(row), comment: row.detail ?? "" };
    case "topic_share":
      return { ...base, activity_type: "topic_share", ...topicFields(row), ...podcastFields(row), nominee: nomineeIdentity(row), platform: row.platform ?? "" };
    case "nomination_share":
      return { ...base, activity_type: "nomination_share", ...podcastFields(row), nominee: nomineeIdentity(row) ?? {}, platform: row.platform ?? "" };
    case "podcast_favorite":
      return { ...base, activity_type: "podcast_favorite", ...podcastFields(row) };
    case "speaker_favorite":
      return { ...base, activity_type: "speaker_favorite", speaker: nomineeIdentity(row) ?? {}, comment: row.detail ?? undefined };
    case "video":
      return { ...base, activity_type: "video_testimonial", ...podcastFields(row), nominee: nomineeIdentity(row) };
  }
}

/** A row of the feed around a speaker: a vote for them, or a fan favoriting them. */
export function toKolActivity(row: ActivityRow): KOLActivity {
  const base = { activity_id: row.id, activity_timestamp: row.createdAt };
  return row.kind === "speaker_favorite"
    ? { ...base, activity_type: "speaker_favorite", fan: actorIdentity(row), comment: row.detail ?? undefined }
    : { ...base, activity_type: "podcast_nomination_vote", ...podcastFields(row), nominee: nomineeIdentity(row), voter: actorIdentity(row), comment: row.detail ?? undefined };
}
