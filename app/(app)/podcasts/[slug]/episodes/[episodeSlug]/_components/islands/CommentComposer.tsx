"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { useEffect, useOptimistic, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Send, X } from "lucide-react";
import { HexagonVoterAvatar } from "@/app/_shared/primitives/avatars";
import { initialsFromName } from "@/utils/utils";
import { postComment } from "../../_lib/actions";
import { SIGN_IN } from "../primitives/delegated";
import { openHostDialog } from "./hostBridge";
import { getCurrentSeconds, isPlaying } from "@/app/_shared/sections/episode/islands/player";

/**
 * The discussion's composer — `EpisodeCommentsSection`'s input row (avatar,
 * inline input, Post, "Pin to current playback time", replying-to chip) as the
 * section's one island. The thread itself is server markup; a row's Reply
 * button carries `data-reply-id` / `data-reply-name`, which this island picks
 * up. Posting is the `postComment` Server Action, then a refresh; the comment shows at once
 * (`useOptimistic`, under the composer) until the refreshed thread carries it, and a failure takes
 * it back, puts the text back in the input and shows the action's message. Signed out, Post opens
 * the sign-in dialog.
 */

interface PendingComment {
  key: number;
  content: string;
  replyTo: string | null;
}
export function CommentComposer({
  episodeId,
  isSignedIn,
  me,
}: {
  episodeId: string;
  isSignedIn: boolean;
  me: { name: string | null; username: string | null; imageUrl: string | null } | null;
}) {
  const router = useRouter();
  const [content, setContent] = useState("");
  const [pinToTime, setPinToTime] = useState(false);
  const [replyTo, setReplyTo] = useState<{ id: string; name: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const [posting, addPosting] = useOptimistic<PendingComment[], PendingComment>([], (list, comment) => [comment, ...list]);
  // SoundCloud default: pin while playing. A manual un-check wins for the session.
  const userTouchedPin = useRef(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // A row's Reply button (server markup) targets this composer.
  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      const el = (event.target as Element | null)?.closest?.<HTMLElement>("[data-reply-id]");
      if (!el?.dataset.replyId) return;
      setReplyTo({ id: el.dataset.replyId, name: el.dataset.replyName || "comment" });
      inputRef.current?.focus();
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, []);

  const post = () => {
    if (!isSignedIn) return openHostDialog("auth", SIGN_IN.discussion);
    if (!content.trim() || pending) return;
    const timestampMs = pinToTime && !replyTo ? Math.round(getCurrentSeconds() * 1000) : null;
    const draft = { content, replyTo };
    setError(null);
    startTransition(async () => {
      addPosting({ key: Date.now(), content: draft.content.trim(), replyTo: draft.replyTo?.name ?? null });
      setContent("");
      setReplyTo(null);
      const result = await postComment({ episodeId, content: draft.content, timestamp_ms: timestampMs, parent_comment_id: draft.replyTo?.id ?? null });
      if (!result.success) {
        // The optimistic comment leaves with the transition; the draft comes back.
        setContent(draft.content);
        setReplyTo(draft.replyTo);
        if (result.error === "sign_in") openHostDialog("auth", SIGN_IN.discussion);
        else setError(result.message);
        return;
      }
      setPinToTime(false);
      refreshPage(router);
    });
  };

  return (
    <>
      <div className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 dark:border-dld-white/10 dark:bg-dld-white/[0.04]">
        {me ? (
          // The placeholder's 32 px box, so the composer is one height signed in and out (the skeleton fit).
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center">
            <HexagonVoterAvatar src={me.imageUrl} initials={initialsFromName(me.name || me.username)} size="sm" />
          </div>
        ) : (
          <div className="h-8 w-8 flex-shrink-0 rounded-full bg-gradient-to-br from-teal-400 to-cyan-500" />
        )}
        <input
          ref={inputRef}
          value={content}
          onChange={(e) => setContent(e.target.value)}
          onFocus={() => {
            if (!userTouchedPin.current && isPlaying()) setPinToTime(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              post();
            }
          }}
          maxLength={4000}
          placeholder={replyTo ? `Reply to ${replyTo.name}…` : "Add to the conversation…"}
          className="flex-1 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-white"
        />
        <button
          type="button"
          onClick={post}
          disabled={pending || !content.trim()}
          className="gradient-btn flex h-8 items-center gap-1.5 rounded-lg bg-dld-violet px-3 text-xs font-medium text-white transition-colors hover:bg-dld-violet/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Send className="h-3 w-3" />
          {pending ? "Posting…" : "Post"}
        </button>
      </div>
      <div className="mt-2 flex items-center justify-between">
        {replyTo ? (
          <button
            type="button"
            onClick={() => setReplyTo(null)}
            className="inline-flex items-center gap-1 rounded-full border border-teal-500/30 bg-teal-500/10 px-2 py-0.5 text-[11px] font-medium text-teal-600 dark:text-teal-400"
          >
            Replying to {replyTo.name}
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
        {error && <p className="text-xs text-red-500">{error}</p>}
      </div>
      {posting.map((comment) => (
        <div key={comment.key} className="mt-3 flex items-start gap-3 opacity-70" aria-live="polite">
          <div className="flex h-8 w-8 flex-shrink-0 items-center justify-center">
            {me ? <HexagonVoterAvatar src={me.imageUrl} initials={initialsFromName(me.name || me.username)} size="sm" /> : null}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-xs">
              <span className="font-semibold text-gray-900 dark:text-white">{me?.name ?? me?.username ?? "You"}</span>
              {comment.replyTo && <span className="truncate text-[11px] text-gray-500">replying to {comment.replyTo}</span>}
              <span className="text-[10px] text-gray-400">Posting…</span>
            </div>
            <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-gray-700 dark:text-gray-300">{comment.content}</p>
          </div>
        </div>
      ))}
    </>
  );
}
