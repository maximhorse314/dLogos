"use client";

import { useState, useTransition } from "react";
import { CornerDownLeft, Play, Search } from "lucide-react";
import type { AskAnswer } from "@/services/episodes";
import { askEpisode } from "../../_lib/actions";
import { GLASS } from "../sectionHeader";
import { seek, SIGN_IN } from "../primitives/delegated";
import { openHostDialog } from "./hostBridge";

/**
 * "Ask the episode" — `components/episode/AskEpisodeSection.tsx`'s composer,
 * suggestion chips and answer card as the section's one island (the header is
 * server markup). The question goes to a Server Action over the ask route
 * (lexical retrieval + DeepSeek, server-side); `episode_v1:ask_submitted` is captured by the action
 * on submit, as the original's does. Citations are `data-seek` controls.
 */
export function AskEpisode({ episodeId, suggestions, isSignedIn }: { episodeId: string; suggestions: string[]; isSignedIn: boolean }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<AskAnswer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  const submit = (q: string) => {
    const trimmed = q.trim();
    if (trimmed.length < 3) return;
    if (!isSignedIn) return openHostDialog("auth", SIGN_IN.ask);
    setError(null);
    startTransition(async () => {
      const result = await askEpisode({ episodeId, question: trimmed });
      if (result.success) setAnswer(result.data);
      else if (result.error === "sign_in") openHostDialog("auth", SIGN_IN.ask);
      else setError(result.message ?? "Couldn't get an answer right now — please try again.");
    });
  };

  return (
    <>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit(question);
        }}
        className="flex items-center gap-2 rounded-xl border border-gray-200 bg-white px-3 py-2 shadow-sm transition focus-within:border-dld-violet/50 dark:border-dld-white/10 dark:bg-dld-white/[0.04] dark:shadow-none"
      >
        <Search className="h-4 w-4 flex-shrink-0 text-gray-400" />
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="What did they say about…?"
          maxLength={300}
          className="flex-1 bg-transparent text-sm text-gray-900 outline-none placeholder:text-gray-400 dark:text-white"
        />
        <button
          type="submit"
          disabled={pending || question.trim().length < 3}
          className="gradient-btn flex h-8 items-center gap-1.5 rounded-lg bg-dld-violet px-3 text-xs font-medium text-white transition-colors hover:bg-dld-violet/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {pending ? "Asking…" : "Ask"}
          <CornerDownLeft className="h-3 w-3" />
        </button>
      </form>

      {suggestions.length > 0 && (
        <div className="mt-3 flex flex-col items-start gap-2">
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setQuestion(s);
                submit(s);
              }}
              disabled={pending}
              title={s}
              // One per row, one line each (truncated), so the section's skeleton can be fitted to the count.
              className="max-w-full truncate rounded-full border border-dld-violet/20 bg-dld-violet/10 px-3 py-1 text-xs font-medium text-dld-violet transition hover:bg-dld-violet/20 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {s}
            </button>
          ))}
        </div>
      )}

      {pending && (
        <div className="mt-5 space-y-2">
          <div className="h-4 w-3/4 animate-pulse rounded bg-gray-100 dark:bg-dld-white/[0.06]" />
          <div className="h-4 w-full animate-pulse rounded bg-gray-100 dark:bg-dld-white/[0.06]" />
          <div className="h-4 w-2/3 animate-pulse rounded bg-gray-100 dark:bg-dld-white/[0.06]" />
        </div>
      )}

      {error && !pending && <p className="mt-4 text-sm text-red-500">{error}</p>}

      {answer && !pending && (
        <div className={`${GLASS} mt-5 border-dld-violet/30 p-4`}>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800 dark:text-gray-100">{answer.answer}</p>
          {answer.citations.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {answer.citations.map((c) => (
                <button
                  key={c.hms}
                  type="button"
                  {...seek(c.seconds)}
                  className="inline-flex items-center gap-1 rounded-full border border-dld-violet/20 bg-dld-violet/10 px-2.5 py-1 text-[11px] font-medium text-dld-violet transition hover:bg-dld-violet/20"
                  aria-label={`Play from ${c.hms}`}
                >
                  <Play className="h-3 w-3" />
                  {c.hms}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}
