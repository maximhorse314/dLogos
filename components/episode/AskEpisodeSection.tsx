"use client";

import React, { useMemo, useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { CornerDownLeft, Play, Search } from "lucide-react";
import { GlassCard } from "@/components/v3";
import { EpisodeSectionHeader } from "./EpisodeSectionHeader";
import { useEpisodePlayer } from "./playerContext";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { useAuthState } from "@/hooks/useAuthState";
import { getFEAccessToken } from "@/utils/auth";
import { captureEvent } from "@/utils/analytics";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import type { ApiResponse } from "@/types/api";
import type { EpisodeChapter } from "@/services/episodes";

interface AskAnswer {
  answer: string;
  citations: Array<{ hms: string; seconds: number }>;
  model: string;
}

interface AskEpisodeSectionProps {
  episodeId: string;
  chapters: EpisodeChapter[];
}

/**
 * "Ask the episode" — a DeepSeek-backed Q&A over the transcript. Lexical
 * retrieval happens server-side; this component owns the composer, the
 * auth-gate (mirrors the comment composer), the answer card with seekable
 * citation chips, and the provider attribution row.
 */
export function AskEpisodeSection({ episodeId, chapters }: AskEpisodeSectionProps) {
  const { seekTo } = useEpisodePlayer();
  const { userSignedIn } = useAuthState();

  const [question, setQuestion] = useState("");
  const [authOpen, setAuthOpen] = useState(false);

  // Suggested prompts from up to 4 chapter titles.
  const suggestions = useMemo(
    () =>
      chapters
        .slice(0, 4)
        .map((c) => `What do they say about ${c.title}?`),
    [chapters]
  );

  const ask = useMutation<AskAnswer, Error, string>({
    mutationFn: async (q: string) => {
      const accessToken = await getFEAccessToken();
      const res = await fetch(`/api/v2/episodes/${episodeId}/ask`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
        body: JSON.stringify({ question: q }),
      });
      let json: ApiResponse<AskAnswer> | null = null;
      try {
        json = (await res.json()) as ApiResponse<AskAnswer>;
      } catch {
        json = null;
      }
      if (!res.ok || !json?.success || !json.data) {
        // Prefer the user-facing envelope `message`; fall back to a generic line.
        throw new Error(
          json?.message ?? "Couldn't get an answer right now — please try again."
        );
      }
      return json.data;
    },
  });

  function submit(q: string) {
    const trimmed = q.trim();
    if (trimmed.length < 3) return;
    if (!userSignedIn) {
      setAuthOpen(true);
      return;
    }
    captureEvent(ANALYTICS_EVENTS.episode.askSubmitted, { episode_id: episodeId });
    ask.mutate(trimmed);
  }

  const answer = ask.data ?? null;

  return (
    <>
      <section id="ask" className="scroll-mt-28">
        <EpisodeSectionHeader
          title="Ask the episode"
          subtitle="AI answers grounded in the full transcript — with timestamps that seek the player."
        >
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
              disabled={ask.isPending || question.trim().length < 3}
              className="gradient-btn flex h-8 items-center gap-1.5 rounded-lg bg-dld-violet px-3 text-xs font-medium text-white transition-colors hover:bg-dld-violet/90 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {ask.isPending ? "Asking…" : "Ask"}
              <CornerDownLeft className="h-3 w-3" />
            </button>
          </form>

          {suggestions.length > 0 && (
            <div className="mt-3 flex flex-wrap gap-2">
              {suggestions.map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setQuestion(s);
                    submit(s);
                  }}
                  disabled={ask.isPending}
                  className="rounded-full border border-dld-violet/20 bg-dld-violet/10 px-3 py-1 text-xs font-medium text-dld-violet transition hover:bg-dld-violet/20 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {s}
                </button>
              ))}
            </div>
          )}

          {ask.isPending && (
            <div className="mt-5 space-y-2">
              <div className="h-4 w-3/4 animate-pulse rounded bg-gray-100 dark:bg-dld-white/[0.06]" />
              <div className="h-4 w-full animate-pulse rounded bg-gray-100 dark:bg-dld-white/[0.06]" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-gray-100 dark:bg-dld-white/[0.06]" />
            </div>
          )}

          {ask.isError && !ask.isPending && (
            <p className="mt-4 text-sm text-red-500">{ask.error.message}</p>
          )}

          {answer && !ask.isPending && (
            <GlassCard hover={false} className="mt-5 border-dld-violet/30 p-4">
              <p className="whitespace-pre-wrap text-sm leading-relaxed text-gray-800 dark:text-gray-100">
                {answer.answer}
              </p>
              {answer.citations.length > 0 && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {answer.citations.map((c) => (
                    <button
                      key={c.hms}
                      type="button"
                      onClick={() => seekTo(c.seconds)}
                      className="inline-flex items-center gap-1 rounded-full border border-dld-violet/20 bg-dld-violet/10 px-2.5 py-1 text-[11px] font-medium text-dld-violet transition hover:bg-dld-violet/20"
                      aria-label={`Play from ${c.hms}`}
                    >
                      <Play className="h-3 w-3" />
                      {c.hms}
                    </button>
                  ))}
                </div>
              )}
            </GlassCard>
          )}
        </EpisodeSectionHeader>
      </section>

      <AuthenticationDialog
        open={authOpen}
        onOpenChange={setAuthOpen}
        onComplete={() => setAuthOpen(false)}
        title="Sign in to ask the episode"
        description="Create an account or sign in to ask AI about this conversation."
        allowEditEmail
      />
    </>
  );
}
