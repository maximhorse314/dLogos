import React, { useMemo, useRef, useState } from "react";
import NextLink from "next/link";
import { Flag, Heart, Play, Send, Star, X } from "lucide-react";
import { useMutation } from "@tanstack/react-query";
import { EpisodeSectionHeader } from "./EpisodeSectionHeader";
import { HexagonVoterAvatar } from "@/components/ui/atoms/avatars/HexagonVoterAvatar";
import { useAuthState } from "@/hooks/useAuthState";
import { useEpisodeComments } from "@/hooks/useEpisodeComments";
import { useEpisodePlayer } from "./playerContext";
import { episodeApiFetch } from "@/hooks/episodeApi";
import { formatMs, formatTimeAgo } from "@/lib/episodes/time";
import { profileUrl } from "@/lib/seo/profileUrl";
import { initialsFromName } from "@/utils/utils";
import { getFEAccessToken } from "@/utils/auth";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import type { EpisodeComment } from "@/interfaces/episode";

/**
 * Report a comment. Uses a raw fetch (not episodeApiFetch) so we can read the
 * envelope `message` and surface it verbatim, per the API-response contract.
 */
async function reportComment(
  commentId: string,
  reason: string | undefined
): Promise<string> {
  const accessToken = await getFEAccessToken();
  const res = await fetch(`/api/v2/episodes/comments/${commentId}/report`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
    },
    body: JSON.stringify({ reason: reason?.trim() || undefined }),
  });
  const json = await res.json().catch(() => null);
  if (!res.ok || !json?.success) {
    throw new Error(
      json?.message || "Couldn't submit the report — please try again."
    );
  }
  return json.message ?? "Thanks — our team will review this comment.";
}

interface EpisodeCommentsSectionProps {
  episodeId: string;
}

/** Compact read-only star rating shown next to a commenter (prototype parity). */
function CommentStars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center" title={`${rating}/5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Star
          key={i}
          className={`h-3 w-3 ${
            i <= rating
              ? "fill-dld-gold2 text-dld-goldInk"
              : "fill-transparent text-gray-300 dark:text-gray-600"
          }`}
        />
      ))}
    </span>
  );
}


function CommentRow({
  comment,
  depth = 0,
  onReply,
  onRequireAuth,
  signedIn,
}: {
  comment: EpisodeComment;
  depth?: number;
  onReply: (c: EpisodeComment) => void;
  onRequireAuth: () => void;
  signedIn: boolean;
}) {
  const { seekTo } = useEpisodePlayer();
  // Optimistic like state, reconciled by the next SWR revalidation.
  const [liked, setLiked] = useState(comment.liked_by_me);
  const [count, setCount] = useState(comment.likes_count);

  // Report flow (session-local): open the inline form, then swap to "Reported".
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reported, setReported] = useState(false);
  const [reportMessage, setReportMessage] = useState<string | null>(null);
  const reportMutation = useMutation({
    mutationFn: () => reportComment(comment.id, reportReason),
    onSuccess: (message) => {
      setReported(true);
      setReportOpen(false);
      setReportReason("");
      setReportMessage(message);
      captureEvent(ANALYTICS_EVENTS.episode.commentReported, {
        comment_id: comment.id,
      });
    },
    onError: (err) => {
      setReportMessage(
        err instanceof Error
          ? err.message
          : "Couldn't submit the report — please try again."
      );
    },
  });

  function openReport() {
    if (!signedIn) {
      onRequireAuth();
      return;
    }
    setReportMessage(null);
    setReportOpen((o) => !o);
  }

  async function toggleLike() {
    if (!signedIn) {
      onRequireAuth();
      return;
    }
    const next = !liked;
    setLiked(next);
    setCount((c) => c + (next ? 1 : -1));
    try {
      await episodeApiFetch(`/api/v2/episodes/comments/${comment.id}/like`, {
        method: next ? "POST" : "DELETE",
      });
    } catch {
      setLiked(!next);
      setCount((c) => c + (next ? -1 : 1));
    }
  }

  const displayName = comment.author.name ?? comment.author.username ?? "Anonymous";
  const href = comment.author.username ? profileUrl(comment.author.username) : null;

  return (
    <div className={depth > 0 ? "ml-11 border-l border-gray-200 pl-4 dark:border-dld-white/10" : ""}>
      <div className="flex items-start gap-3 py-3">
        <div className="flex-shrink-0">
          {href ? (
            <NextLink href={href} aria-label={`${displayName}'s profile`}>
              <HexagonVoterAvatar
                src={comment.author.image_url}
                alt={displayName}
                initials={initialsFromName(comment.author.name ?? comment.author.username)}
                size="md"
              />
            </NextLink>
          ) : (
            <HexagonVoterAvatar
              src={comment.author.image_url}
              alt={displayName}
              initials={initialsFromName(comment.author.name ?? comment.author.username)}
              size="md"
            />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            {href ? (
              <NextLink
                href={href}
                className="text-xs font-semibold text-gray-900 transition-colors hover:text-teal-500 dark:text-white dark:hover:text-teal-400"
              >
                {displayName}
              </NextLink>
            ) : (
              <span className="text-xs font-semibold text-gray-900 dark:text-white">{displayName}</span>
            )}
            {comment.author.username && (
              <span className="text-[11px] text-gray-500">@{comment.author.username}</span>
            )}
            {comment.author.rating != null && <CommentStars rating={comment.author.rating} />}
            <span className="text-gray-300 dark:text-gray-700">·</span>
            <span className="text-[10px] text-gray-400">{formatTimeAgo(comment.created_at)}</span>
          </div>
          <p className="mt-1 whitespace-pre-wrap text-sm leading-relaxed text-gray-700 dark:text-gray-300">
            {comment.content}
          </p>
          <div className="mt-1.5 flex items-center gap-4">
            <button
              type="button"
              onClick={toggleLike}
              aria-label={liked ? "Unlike" : "Like"}
              aria-pressed={liked}
              className={`inline-flex items-center gap-1 text-[11px] font-medium transition ${
                liked
                  ? "text-rose-600 dark:text-rose-400"
                  : "text-gray-500 hover:text-gray-900 dark:hover:text-white"
              }`}
            >
              <Heart className={`h-3 w-3 ${liked ? "fill-current" : ""}`} />
              {count}
            </button>
            {comment.timestamp_ms !== null && (
              <button
                type="button"
                onClick={() => seekTo(comment.timestamp_ms! / 1000)}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 transition hover:text-dld-violet"
                aria-label={`Play from ${formatMs(comment.timestamp_ms)}`}
              >
                <Play className="h-3 w-3" />
                {formatMs(comment.timestamp_ms)}
              </button>
            )}
            {depth === 0 && (
              <button
                type="button"
                onClick={() => onReply(comment)}
                className="text-[11px] font-medium text-gray-500 transition hover:text-gray-900 dark:hover:text-white"
              >
                Reply
              </button>
            )}
            {reported ? (
              <span className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-400">
                <Flag className="h-3 w-3 fill-current" />
                Reported
              </span>
            ) : (
              <button
                type="button"
                onClick={openReport}
                aria-label="Report comment"
                aria-expanded={reportOpen}
                className="inline-flex items-center gap-1 text-[11px] font-medium text-gray-500 transition hover:text-rose-600 dark:hover:text-rose-400"
              >
                <Flag className="h-3 w-3" />
                Report
              </button>
            )}
          </div>

          {reportOpen && !reported && (
            <div className="mt-2 rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-dld-white/10 dark:bg-dld-white/[0.04]">
              <textarea
                value={reportReason}
                onChange={(e) => setReportReason(e.target.value)}
                maxLength={500}
                rows={2}
                placeholder="Reason (optional)…"
                className="w-full resize-none bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-white"
              />
              <div className="mt-1.5 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setReportOpen(false);
                    setReportReason("");
                    setReportMessage(null);
                  }}
                  className="rounded-lg px-2.5 py-1 text-xs font-medium text-gray-500 transition hover:text-gray-900 dark:hover:text-white"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => reportMutation.mutate()}
                  disabled={reportMutation.isPending}
                  className="flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1 text-xs font-medium text-white transition-colors hover:bg-rose-600/90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <Flag className="h-3 w-3" />
                  {reportMutation.isPending ? "Reporting…" : "Report"}
                </button>
              </div>
            </div>
          )}
          {reportMessage && (
            <p className="mt-1.5 text-[11px] text-gray-500">{reportMessage}</p>
          )}
        </div>
      </div>
    </div>
  );
}

export function EpisodeCommentsSection({ episodeId }: EpisodeCommentsSectionProps) {
  const { userSignedIn, userInfo } = useAuthState();
  const { comments: commentsData, isLoading, mutate } = useEpisodeComments(episodeId);
  const { getCurrentSeconds, isPlaying } = useEpisodePlayer();

  const [content, setContent] = useState("");
  const [pinToTime, setPinToTime] = useState(false);
  const [replyTo, setReplyTo] = useState<EpisodeComment | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [authOpen, setAuthOpen] = useState(false);
  // SoundCloud default: pin while playing. A manual un-check wins for the session.
  const userTouchedPin = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  function handleComposerFocus() {
    if (!userTouchedPin.current && isPlaying()) setPinToTime(true);
  }

  const comments = useMemo(() => commentsData?.comments ?? [], [commentsData]);
  // Single-level threads: newest top-level first (API order), replies oldest-first.
  const topLevel = useMemo(() => comments.filter((c) => !c.parent_comment_id), [comments]);
  const repliesByParent = useMemo(() => {
    const map = new Map<string, EpisodeComment[]>();
    for (const c of comments) {
      if (!c.parent_comment_id) continue;
      const list = map.get(c.parent_comment_id) ?? [];
      list.push(c);
      map.set(c.parent_comment_id, list);
    }
    map.forEach((list) => list.sort((a, b) => a.created_at.localeCompare(b.created_at)));
    return map;
  }, [comments]);
  const totalCount = comments.length;

  function startReply(c: EpisodeComment) {
    setReplyTo(c);
    inputRef.current?.focus();
  }

  async function handlePost() {
    if (!userSignedIn) {
      setAuthOpen(true);
      return;
    }
    if (!content.trim()) return;

    const timestamp_ms = pinToTime && !replyTo ? Math.round(getCurrentSeconds() * 1000) : null;

    setSubmitting(true);
    setSubmitError(null);
    try {
      await episodeApiFetch(`/api/v2/episodes/${episodeId}/comments`, {
        method: "POST",
        body: JSON.stringify({
          content: content.trim(),
          timestamp_ms,
          parent_comment_id: replyTo?.id ?? null,
        }),
      });
      setContent("");
      setPinToTime(false);
      setReplyTo(null);
      await mutate();
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : "Failed to post comment");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <section id="discussion" className="scroll-mt-28">
        <EpisodeSectionHeader
          title="Discussion"
          subtitle={`${totalCount} comment${totalCount === 1 ? "" : "s"} · timestamp your take`}
        >
          {/* Composer — prototype style: avatar + inline input + Post. Signed-in
              fans see their own hexagon avatar; guests get the neutral disc. */}
          <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-dld-white/10 dark:bg-dld-white/[0.04]">
            {userInfo ? (
              <div className="flex-shrink-0">
                <HexagonVoterAvatar
                  src={userInfo.image_url ?? null}
                  alt="Your avatar"
                  initials={initialsFromName(
                    [userInfo.first_name, userInfo.last_name].filter(Boolean).join(" ") ||
                      userInfo.username
                  )}
                  size="md"
                />
              </div>
            ) : (
              <div className="h-8 w-8 flex-shrink-0 rounded-full bg-gradient-to-br from-teal-400 to-cyan-500" />
            )}
            <input
              ref={inputRef}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              onFocus={handleComposerFocus}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void handlePost();
                }
              }}
              maxLength={4000}
              placeholder={
                replyTo
                  ? `Reply to ${replyTo.author.name ?? replyTo.author.username ?? "comment"}…`
                  : "Add to the conversation…"
              }
              className="flex-1 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-white"
            />
            <button
              onClick={handlePost}
              disabled={submitting || !content.trim()}
              className="gradient-btn flex h-8 items-center gap-1.5 rounded-lg bg-dld-violet px-3 text-xs font-medium text-white transition-colors hover:bg-dld-violet/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <Send className="h-3 w-3" />
              {submitting ? "Posting…" : "Post"}
            </button>
          </div>
          <div className="mt-2 flex items-center justify-between">
            {replyTo ? (
              <button
                type="button"
                onClick={() => setReplyTo(null)}
                className="inline-flex items-center gap-1 rounded-full border border-teal-500/30 bg-teal-500/10 px-2 py-0.5 text-[11px] font-medium text-teal-600 dark:text-teal-400"
              >
                Replying to {replyTo.author.name ?? replyTo.author.username ?? "comment"}
                <X className="h-3 w-3" />
              </button>
            ) : (
              <label className="flex cursor-pointer select-none items-center gap-2 text-xs text-gray-500">
                <input
                  type="checkbox"
                  checked={pinToTime}
                  onChange={(e) => {
                    userTouchedPin.current = true;
                    setPinToTime(e.target.checked);
                  }}
                  className="rounded border-gray-300 text-dld-violet focus:ring-dld-violet/30"
                />
                Pin to current playback time
              </label>
            )}
            {submitError && <p className="text-xs text-red-500">{submitError}</p>}
          </div>

          {/* Thread */}
          {isLoading && !commentsData ? (
            <div className="mt-4 space-y-3">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-20 animate-pulse rounded-xl bg-gray-100 dark:bg-dld-white/[0.04]" />
              ))}
            </div>
          ) : topLevel.length === 0 ? (
            <p className="mt-4 text-sm text-gray-500">No comments yet. Start the discussion.</p>
          ) : (
            <div className="mt-3 divide-y divide-gray-100 dark:divide-dld-white/5">
              {topLevel.map((c) => (
                <div key={c.id}>
                  <CommentRow
                    comment={c}
                    onReply={startReply}
                    onRequireAuth={() => setAuthOpen(true)}
                    signedIn={userSignedIn}
                  />
                  {(repliesByParent.get(c.id) ?? []).map((r) => (
                    <CommentRow
                      key={r.id}
                      comment={r}
                      depth={1}
                      onReply={startReply}
                      onRequireAuth={() => setAuthOpen(true)}
                      signedIn={userSignedIn}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
        </EpisodeSectionHeader>
      </section>

      <AuthenticationDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        onComplete={() => setAuthOpen(false)}
        title="Sign in to join the discussion"
        description="Create an account or sign in to post comments."
        allowEditEmail
      />
    </>
  );
}
