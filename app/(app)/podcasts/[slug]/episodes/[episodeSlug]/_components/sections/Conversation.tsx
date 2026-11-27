import { Flag, Heart, Play, Star } from "lucide-react";
import { StarRating } from "@/app/_shared/primitives/StarRating";
import { formatMs } from "@/lib/episodes/time";
import { profileUrl } from "@/lib/seo/profileUrl";
import { withProfileView } from "@/lib/profile/viewOverride";
import { initialsFromName } from "@/utils/utils";
import { HexagonVoterAvatar } from "@/app/_shared/primitives/avatars";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import type { EpisodeCommentRow } from "@/app/_shared/sections/episode/reads";
import type { SectionProps } from "../../_lib/sectionTypes";
import type { EpisodePageModel } from "../../_lib/pageModel";
import { liveData } from "../../_lib/liveModel";
import { ViewerSlot } from "@/app/_shared/lib/viewer/slots";
import { EpisodeSectionHeader, GLASS } from "../sectionHeader";
import { action, dialog, seek, SIGN_IN } from "../primitives/delegated";
import { Transcript } from "../islands/Transcript";
import { AskEpisode } from "../islands/AskEpisode";
import { CommentComposer } from "../islands/CommentComposer";

/**
 * The transcript, Ask, Ratings & reviews and Discussion sections.
 *
 * - **Transcript** is one island (it fetches on first open).
 * - **Ask** is a server header over its form island; the suggestions are
 *   chapter titles, read here. Whether the viewer is signed in comes from its viewer hole.
 * - **Reviews** is `EpisodeReviewsSection` as server markup over the cached
 *   ratings read (the original refetches it with SWR).
 * - **Discussion** is `EpisodeCommentsSection`: the thread is server markup
 *   (likes, reply, report and seek are delegated controls), the composer is
 *   the section's island. The cached thread is the signed-out one; for a
 *   signed-in viewer the viewer hole renders the thread as of now with their
 *   hearts and avatar (a viewer slot, streamed in the page's response).
 */

export function TranscriptSection({ model }: SectionProps) {
  return <Transcript episodeId={model.episode.id} />;
}

async function askSuggestions(model: EpisodePageModel) {
  const { chapters } = await model.data.breakdown();
  return chapters.slice(0, 4).map((c) => `What do they say about ${c.title}?`);
}

export async function AskSection({ model }: SectionProps) {
  const suggestions = await askSuggestions(model);
  return (
    <EpisodeSectionHeader
      id="ask"
      title="Ask the episode"
      subtitle="AI answers grounded in the full transcript — with timestamps that seek the player."
    >
      {/* The form looks the same signed in; only what a submit does differs (the action re-checks). */}
      <ViewerSlot id="ask" pending="default">
        <AskEpisode episodeId={model.episode.id} suggestions={suggestions} isSignedIn={false} />
      </ViewerSlot>
    </EpisodeSectionHeader>
  );
}

/** Ask for a signed-in viewer (a viewer hole): a submit asks at once. */
export async function ViewerAsk({ model }: SectionProps) {
  return <AskEpisode episodeId={model.episode.id} suggestions={await askSuggestions(model)} isSignedIn />;
}

export async function ReviewsSection({ model }: SectionProps) {
  const { count, reviews } = await model.data.ratings();
  const written = reviews.filter((r) => r.review);
  return (
    <EpisodeSectionHeader
      id="reviews"
      title="Ratings & reviews"
      subtitle={count === 0 ? "No ratings yet" : `${count} ${count === 1 ? "rating" : "ratings"}`}
    >
      {written.length === 0 ? (
        <p className="text-sm text-gray-500">No written reviews yet. Be the first to share what you thought.</p>
      ) : (
        <div className="space-y-4">
          {written.map((review) => (
            <div key={review.id} className={`${GLASS} p-5`}>
              <div className="flex items-center justify-between mb-2">
                <span className="text-sm font-semibold text-gray-900 dark:text-white">
                  {review.author.name ?? review.author.username ?? "Anonymous"}
                </span>
                <StarRating value={review.stars} starClassName="w-4 h-4" className="gap-0.5" />
              </div>
              <p className="text-sm text-gray-600 dark:text-gray-300 leading-relaxed">{review.review}</p>
            </div>
          ))}
        </div>
      )}
    </EpisodeSectionHeader>
  );
}

export async function DiscussionSection({ model }: SectionProps) {
  const comments = await model.data.comments();
  return (
    // The cached thread is the signed-out one; a signed-in viewer's is their hole's, never this first.
    <ViewerSlot id="discussion">
      <Discussion model={model} comments={comments} viewer={null} />
    </ViewerSlot>
  );
}

/** The signed-in viewer's thread (a viewer hole): read as of now, with their hearts
 *  and their avatar in the composer. */
export async function ViewerDiscussion({ model }: SectionProps) {
  const read = await liveData(model).discussion();
  // A failed read keeps the cached thread (the slot's default).
  if (!read) return null;
  return <Discussion model={model} comments={read.comments} viewer={{ liked: new Set(read.liked), me: read.me }} />;
}

type DiscussionViewer = { liked: Set<string>; me: { name: string | null; username: string | null; imageUrl: string | null } | null };

function Discussion({ model, comments, viewer }: { model: EpisodePageModel; comments: EpisodeCommentRow[]; viewer: DiscussionViewer | null }) {
  // Single-level threads: newest top-level first (the read's order), replies oldest-first.
  const topLevel = comments.filter((c) => !c.parent_comment_id);
  const replies = new Map<string, EpisodeCommentRow[]>();
  for (const c of comments) {
    if (!c.parent_comment_id) continue;
    replies.set(c.parent_comment_id, [...(replies.get(c.parent_comment_id) ?? []), c]);
  }
  replies.forEach((list) => list.sort((a, b) => a.created_at.localeCompare(b.created_at)));
  const row = (c: EpisodeCommentRow, depth: number) => (
    <CommentRow key={c.id} comment={c} depth={depth} liked={!!viewer?.liked.has(c.id)} signedIn={!!viewer} />
  );

  return (
    <EpisodeSectionHeader
      id="discussion"
      title="Discussion"
      subtitle={`${comments.length} comment${comments.length === 1 ? "" : "s"} · timestamp your take`}
    >
      <CommentComposer episodeId={model.episode.id} isSignedIn={!!viewer} me={viewer?.me ?? null} />
      {topLevel.length === 0 ? (
        <p className="mt-4 text-sm text-gray-500">No comments yet. Start the discussion.</p>
      ) : (
        <div className="mt-3 divide-y divide-gray-100 dark:divide-dld-white/5">
          {topLevel.map((c) => (
            <div key={c.id}>
              {row(c, 0)}
              {(replies.get(c.id) ?? []).map((r) => row(r, 1))}
            </div>
          ))}
        </div>
      )}
    </EpisodeSectionHeader>
  );
}

/** A commenter's own rating of this episode, as whole stars (the original's `CommentStars`). */
function CommentStars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex shrink-0 items-center" title={`${rating}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={`h-3 w-3 ${i <= rating ? "fill-dld-gold2 text-dld-goldInk" : "fill-transparent text-gray-300 dark:text-gray-600"}`}
        />
      ))}
    </span>
  );
}

const ROW_ACTION = "inline-flex items-center gap-1 text-[11px] font-medium transition";

function CommentRow({ comment, depth, liked, signedIn }: { comment: EpisodeCommentRow; depth: number; liked: boolean; signedIn: boolean }) {
  const name = comment.author.name ?? comment.author.username ?? "Anonymous";
  // The App Router profile page is slug-only; a commenter is shown as a fan.
  const href = comment.author.slug ? withProfileView(profileUrl(comment.author.slug), "fan") : null;
  const avatar = <HexagonVoterAvatar src={comment.author.image_url} initials={initialsFromName(comment.author.name ?? comment.author.username)} size="md" />;
  const needsSignIn = dialog("auth", SIGN_IN.discussion);

  return (
    <div className={depth > 0 ? "ml-11 border-l border-gray-200 pl-4 dark:border-dld-white/10" : ""}>
      <div className="flex items-start gap-3 py-3">
        <div className="flex-shrink-0">
          {href ? (
            <SiteLink href={href} aria-label={`${name}'s profile`}>
              {avatar}
            </SiteLink>
          ) : (
            avatar
          )}
        </div>
        <div className="min-w-0 flex-1">
          {/* One line (the handle truncates), so a row's height is its comment's lines (the skeleton fit). */}
          <div className="flex min-w-0 items-center gap-1.5 whitespace-nowrap">
            {href ? (
              <SiteLink href={href} className="min-w-0 truncate text-xs font-semibold text-gray-900 transition-colors hover:text-teal-500 dark:text-white dark:hover:text-teal-400">
                {name}
              </SiteLink>
            ) : (
              <span className="min-w-0 truncate text-xs font-semibold text-gray-900 dark:text-white">{name}</span>
            )}
            {comment.author.username && <span className="min-w-0 truncate text-[11px] text-gray-500">@{comment.author.username}</span>}
            {comment.author.rating != null && <CommentStars rating={comment.author.rating} />}
            <span className="shrink-0 text-gray-300 dark:text-gray-700">·</span>
            <span className="shrink-0 text-[10px] text-gray-400">{comment.ago}</span>
          </div>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-gray-700 dark:text-gray-300">{comment.content}</p>
          <div className="mt-1.5 flex items-center gap-4">
            <button
              type="button"
              {...(signedIn ? action("comment-like", { commentId: comment.id, liked: String(liked) }) : needsSignIn)}
              aria-label={liked ? "Unlike" : "Like"}
              aria-pressed={liked}
              className={`${ROW_ACTION} data-[pending=true]:opacity-50 ${
                liked ? "text-rose-600 dark:text-rose-400" : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
              }`}
            >
              <Heart className={`h-3 w-3 ${liked ? "fill-current" : ""}`} />
              {comment.likes_count}
            </button>
            {comment.timestamp_ms !== null && (
              <button
                type="button"
                {...seek(comment.timestamp_ms / 1000)}
                className={`${ROW_ACTION} text-gray-500 hover:text-dld-violet`}
                aria-label={`Play from ${formatMs(comment.timestamp_ms)}`}
              >
                <Play className="h-3 w-3" />
                {formatMs(comment.timestamp_ms)}
              </button>
            )}
            {depth === 0 && (
              <button
                type="button"
                data-reply-id={comment.id}
                data-reply-name={name}
                className={`${ROW_ACTION} text-gray-500 hover:text-gray-900 dark:hover:text-white`}
              >
                Reply
              </button>
            )}
            <button
              type="button"
              {...(signedIn ? dialog("report-comment", { commentId: comment.id }) : needsSignIn)}
              aria-label="Report comment"
              className={`${ROW_ACTION} text-gray-500 hover:text-rose-600 dark:hover:text-rose-400`}
            >
              <Flag className="h-3 w-3" />
              Report
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
