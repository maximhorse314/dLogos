"use client";

import { useState, useMemo, useEffect } from "react";
import useSWR from "swr";
import { GoldRingAvatar, PodcastGradientBorder } from "@/components/v3/V3Primitives";
import { BlinkerArrow } from "@/components/ui/atoms/blinker-arrow/BlinkerArrow";
import { getHighResTwitterAvatar, formatTwitterHandle } from "@/utils/utils";
import { getFEAccessToken } from "@/utils/auth";
import { useAuthState } from "@/hooks/useAuthState";
import { getAuthLevel } from "@/utils/userStorage";
import { useAutoSeedMissingInfo } from "@/hooks/useAutoSeedMissingInfo";
import TopicsList from "./TopicsList";
import type { Podcast } from "@/interfaces/podcast";
import type { VoteResult, ShapeResult, ShapeResultItem, TopicItem } from "./types";
import { toast } from "@/components/ui/use-toast";

import Image from "next/image";
interface StepShapeProps {
  podcast: Podcast;
  voteResult?: VoteResult | null; // null = general mode (2b), present = guest-specific (2a)
  onShape: (result: ShapeResult) => void;
  onSkip: () => void;
  /** Prompt a deep login when a non-deep user tries to upvote. */
  onAuthRequired?: () => void;
}

const fetcher = (url: string) => fetch(url).then((r) => r.json());

const SEEDING_PHRASES = [
  "Consulting the Zeitgeist DJ...",
  "Asking the internet what's spicy right now...",
  "Brewing conversation starters...",
  "Scanning headlines for hot takes...",
  "Finding questions nobody's brave enough to ask...",
  "Summoning the discourse...",
  "Generating takes hotter than your coffee...",
  "Reading the room (and the internet)...",
  "Cooking up something worth discussing...",
  "Doing the research so you don't have to...",
];

function SeedingPhrase() {
  const [index, setIndex] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => {
      setIndex(i => (i + 1) % SEEDING_PHRASES.length);
    }, 2500);
    return () => clearInterval(interval);
  }, []);
  return (
    <span className="text-xs text-gray-400 dark:text-gray-500 font-medium">
      {SEEDING_PHRASES[index]}
    </span>
  );
}

export default function StepShape({ podcast, voteResult, onShape, onSkip, onAuthRequired }: StepShapeProps) {
  const { userInfo } = useAuthState();
  const [topicText, setTopicText] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [votedIds, setVotedIds] = useState<Set<string>>(new Set());
  const [hasUpvoted, setHasUpvoted] = useState(false);

  const isGuestMode = !!voteResult;
  const nominee = voteResult?.nominee;
  const speakerHandle = nominee?.x_handle?.replace(/^@/, "") || null;
  const firstName =
    nominee?.first_name || (speakerHandle ? `@${speakerHandle}` : "this guest");

  const avatarUrl = nominee?.image_url
    ? getHighResTwitterAvatar(nominee.image_url)
    : undefined;

  // Filter topics to this guest+podcast pair so fresh AI-seeded suggestions
  // (0 votes, competing with podcast-wide topics for other guests) actually
  // surface in the top-10. formatTwitterHandle → "@handle" matches the AI
  // seed format in /api/v2/topics/recommendations.
  const formattedHandle = formatTwitterHandle(speakerHandle);
  const topicsKey = useMemo(() => {
    const params = new URLSearchParams({
      podcast_id: podcast.id,
      sort: "most_upvoted",
      limit: "10",
    });
    if (formattedHandle) {
      params.set("speaker_x_handle", formattedHandle);
    }
    return `/api/v2/topics?${params.toString()}`;
  }, [podcast.id, formattedHandle]);

  const { data: topicsResponse, mutate: mutateTopics, isValidating: isValidatingTopics } = useSWR(topicsKey, fetcher, {
    revalidateOnFocus: true,
    revalidateOnReconnect: true,
    revalidateIfStale: true,
    keepPreviousData: true,
  });

  // Suggestions returned by the recommendations API — used as click-to-prefill
  // chips when DB has no topics yet (e.g. seeding still in flight, or OpenAI
  // failed to generate any). Lets the user always have something tangible
  // even before the topics list populates.
  const [apiSuggestions, setApiSuggestions] = useState<Array<{ text: string; type: "topic" | "question" }>>([]);

  // Seed AI topics on mount. The hook short-circuits when AI topics already
  // exist for this (podcast, speaker), uses a ref so React strict mode and
  // re-renders never double-fire, and retries with exponential backoff on
  // failure. The API itself dedupes concurrent requests across visitors.
  const existingTopicsForSeed = useMemo(() => {
    if (!topicsResponse?.success || !topicsResponse.data?.topics) return [];
    return (topicsResponse.data.topics as Array<{ source?: string; speaker_x_handle?: string }>).map(t => ({
      source: t.source,
      speaker_x_handle: t.speaker_x_handle,
    }));
  }, [topicsResponse]);

  const { isSeeding: isSeedingAi } = useAutoSeedMissingInfo({
    podcastId: podcast.id,
    speakerXHandle: speakerHandle,
    podcastName: podcast.name,
    guestName: firstName,
    existingTopics: existingTopicsForSeed,
    // SWR returns data === undefined while loading. Once data arrives (success
    // or empty), we can safely decide whether to fire.
    isLoadingExisting: !topicsResponse,
    onResolved: ({ suggestions, seeded, alreadySeeded }) => {
      if (suggestions.length > 0) setApiSuggestions(suggestions);
      if (seeded || alreadySeeded) mutateTopics();
    },
  });

  // Transform API response to TopicItem[]
  const topics: TopicItem[] = useMemo(() => {
    if (!topicsResponse?.success || !topicsResponse.data?.topics) return [];
    return topicsResponse.data.topics.map(
      (t: { id: string; title: string; type: string; votes_count: number; has_voted: boolean; source?: string }) => ({
        id: t.id,
        text: t.title,
        type: t.type as TopicItem["type"],
        upvotes: t.votes_count,
        hasVoted: t.has_voted,
        source: t.source,
      })
    );
  }, [topicsResponse]);

  // Initialize votedIds from topics that already have has_voted: true
  useMemo(() => {
    const initialVoted = new Set<string>();
    for (const topic of topics) {
      if (topic.hasVoted) {
        initialVoted.add(topic.id);
      }
    }
    if (initialVoted.size > 0) {
      setVotedIds((prev) => {
        const merged = new Set(prev);
        initialVoted.forEach((id) => merged.add(id));
        return merged;
      });
    }
  }, [topics]);

  // Track which topics were newly upvoted in this session (not pre-existing)
  const [newlyVotedIds, setNewlyVotedIds] = useState<Set<string>>(new Set());

  // Toggle the user's vote on an existing topic — click to upvote, click again
  // to remove. Optimistic, with rollback on failure.
  const handleUpvote = async (topicId: string) => {
    // Voting writes content — the topic-votes endpoint only accepts a deep
    // account. Shallow (email-only) sessions can't satisfy it, so prompt a
    // login instead of firing a request that 401s and leaves the count stuck.
    if (getAuthLevel(userInfo) !== "deep") {
      onAuthRequired?.();
      return;
    }

    const wasVoted = votedIds.has(topicId);
    const delta = wasVoted ? -1 : 1;

    // Optimistically flip the vote + count so the UI reacts instantly;
    // revalidate (or roll back) once the server responds.
    const flip = (add: boolean) => (prev: Set<string>) => {
      const next = new Set(prev);
      if (add) next.add(topicId);
      else next.delete(topicId);
      return next;
    };
    setVotedIds(flip(!wasVoted));
    setNewlyVotedIds(flip(!wasVoted));
    if (!wasVoted) setHasUpvoted(true);
    mutateTopics(
      (current: any) => {
        if (!current?.data?.topics) return current;
        return {
          ...current,
          data: {
            ...current.data,
            topics: current.data.topics.map((t: any) =>
              t.id === topicId
                ? { ...t, has_voted: !wasVoted, votes_count: Math.max(0, (t.votes_count || 0) + delta) }
                : t
            ),
          },
        };
      },
      { revalidate: false }
    );

    try {
      const accessToken = await getFEAccessToken();
      const response = await fetch(`/api/v2/topics/${topicId}/votes`, {
        method: wasVoted ? "DELETE" : "POST",
        headers: {
          "Content-Type": "application/json",
          ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        },
      });

      // POST: 409 = already voted; DELETE: 404 = vote already gone. Both are
      // benign no-ops that match our optimistic state, so don't treat as errors.
      const benign = wasVoted ? 404 : 409;
      if (!response.ok && response.status !== benign) {
        throw new Error(wasVoted ? "Failed to remove vote" : "Failed to upvote");
      }

      toast({ title: wasVoted ? "Vote removed" : "Upvoted!" });
      // Revalidate so the count reflects server truth and the topic moves from
      // "Suggested" to claimed.
      mutateTopics();
    } catch (error) {
      console.error("Vote toggle failed:", error);
      // Roll back the optimistic change and restore the server count.
      setVotedIds(flip(wasVoted));
      setNewlyVotedIds(flip(wasVoted));
      mutateTopics();
      toast({ title: wasVoted ? "Failed to remove vote" : "Failed to upvote", variant: "destructive" });
    }
  };

  // Handle "Shape" button — submit typed topic if any, collect all engaged topics, advance
  const handleSubmit = async () => {
    setIsSubmitting(true);
    const items: ShapeResultItem[] = [];

    // Submit typed topic if present
    if (topicText.trim()) {
      try {
        const accessToken = await getFEAccessToken();
        const response = await fetch("/api/v2/topics", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
          },
          body: JSON.stringify({
            title: topicText.trim(),
            podcast_id: podcast.id,
            speaker_x_handle: speakerHandle || null,
          }),
        });
        const data = await response.json();
        const newTopic = data.data?.topic;
        items.push({
          topicText: topicText.trim(),
          topicType: newTopic?.type || "question",
          topicAction: "submitted",
          upvotes: newTopic?.votes_count || 1,
        });
      } catch {
        // Still include the typed topic even if API fails
        items.push({
          topicText: topicText.trim(),
          topicType: "question",
          topicAction: "submitted",
          upvotes: 1,
        });
      }
    }

    // Collect all newly upvoted topics
    Array.from(newlyVotedIds).forEach((topicId) => {
      const topic = topics.find((t) => t.id === topicId);
      if (topic) {
        items.push({
          topicText: topic.text,
          topicType: topic.type,
          topicAction: "upvoted",
          // topic.upvotes already includes this session's optimistic +1.
          upvotes: topic.upvotes,
        });
      }
    });

    if (items.length > 0) {
      const submitted = items.filter(i => i.topicAction === "submitted").length;
      const upvoted = items.filter(i => i.topicAction === "upvoted").length;
      const parts = [submitted && `${submitted} suggested`, upvoted && `${upvoted} upvoted`].filter(Boolean);
      toast({ title: `Topics shaped: ${parts.join(", ")}` });
      onShape({ items, speakerXHandle: speakerHandle });
    }
    setIsSubmitting(false);
  };

  const canSubmit = topicText.trim().length > 0 || newlyVotedIds.size > 0;

  return (
    <div>
      {/* Avatar Row */}
      <div className="flex items-center justify-center gap-4 py-4 px-5 bg-gray-50 dark:bg-dld-white/[0.03]">
        {isGuestMode ? (
          <>
            <GoldRingAvatar
              size="lg"
              name={firstName}
              imageUrl={avatarUrl}
            />
            <BlinkerArrow size="sm" />
          </>
        ) : null}

        <PodcastGradientBorder>
          <Image
            src={podcast.image_url || ""}
            alt={podcast.name}
            width={48}
            height={48}
            sizes="48px"
            className="w-12 h-12 rounded-lg object-cover"
          />
        </PodcastGradientBorder>
      </div>

      {/* Body */}
      <div className="px-5 py-3">
        {/* Topic input */}
        <textarea
          className="w-full bg-gray-50 dark:bg-white/[0.06] border border-gray-200 dark:border-dld-white/10 rounded-lg text-sm text-gray-900 dark:text-white placeholder-gray-400 dark:placeholder-gray-600 focus:outline-none focus:border-dld-violet/50 transition-colors p-3 resize-none"
          rows={2}
          placeholder="What would you like covered on this episode?"
          value={topicText}
          onChange={(e) => setTopicText(e.target.value)}
        />

        {/* Existing topics */}
        <div className="mt-3 max-h-[280px] overflow-y-auto">
          {/* Keep skeleton visible while EITHER seeding is in flight OR SWR is
              still revalidating — never hide on a fixed timer, since OpenAI web
              search routinely takes longer than any reasonable timeout. */}
          {(isSeedingAi || isValidatingTopics) && topics.length === 0 && (
            <div className="space-y-2">
              <div className="flex items-center gap-2 px-1 mb-1">
                <div className="w-4 h-4 rounded-full border-2 border-dld-gold2/40 border-t-dld-gold2 animate-spin" />
                <SeedingPhrase />
              </div>
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="rounded-xl border border-dashed border-gray-200 dark:border-gray-700/50 p-3 animate-pulse"
                  style={{ animationDelay: `${i * 150}ms` }}
                >
                  <div className="flex gap-3 items-center">
                    <div className="w-[42px] h-[44px] rounded-xl bg-gray-100 dark:bg-gray-800/60" />
                    <div className="flex-1 space-y-2">
                      <div className="h-3.5 rounded-full bg-gray-100 dark:bg-gray-800/60" style={{ width: `${80 - i * 10}%` }} />
                      <div className="h-3.5 rounded-full bg-gray-100 dark:bg-gray-800/40" style={{ width: `${55 - i * 8}%` }} />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
          {topics.length > 0 && (
            <TopicsList
              topics={topics}
              onUpvote={handleUpvote}
              votedIds={votedIds}
              label={
                isGuestMode
                  ? "or upvote existing questions for this guest:"
                  : "or upvote from the community:"
              }
            />
          )}
          {/* Loading complete but DB has no topics for this guest — fall back
              to the API's suggestions as click-to-prefill chips so the modal
              never feels empty. */}
          {!isSeedingAi && !isValidatingTopics && topics.length === 0 && apiSuggestions.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-gray-500 dark:text-gray-400 px-1 mb-1">
                Tap a suggestion to use it:
              </p>
              {apiSuggestions.slice(0, 5).map((s, i) => (
                <button
                  key={i}
                  onClick={() => setTopicText(s.text)}
                  className="w-full text-left rounded-xl border border-gray-200 dark:border-dld-white/10 p-3 text-sm text-gray-700 dark:text-gray-200 hover:border-dld-violet/40 hover:bg-dld-violet/5 transition-colors"
                >
                  <span className="mr-2 text-gray-400 dark:text-gray-500">
                    {s.type === "question" ? "?" : "💡"}
                  </span>
                  {s.text}
                </button>
              ))}
            </div>
          )}
          {/* Truly empty — no topics, no API suggestions. Tell the user the
              input above still works. */}
          {!isSeedingAi && !isValidatingTopics && topics.length === 0 && apiSuggestions.length === 0 && (
            <p className="text-sm text-gray-400 dark:text-gray-500 text-center py-4">
              No suggestions yet — type your own above ↑
            </p>
          )}
        </div>

        {/* CTA */}
        <button
          onClick={handleSubmit}
          disabled={!canSubmit || isSubmitting}
          className="w-full bg-dld-violet text-white font-author font-medium rounded-lg px-4 py-3 text-base active:scale-95 transition-all duration-200 disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2 mt-3"
        >
          Submit
        </button>

        {/* Skip */}
        <button
          onClick={onSkip}
          className="w-full text-center text-gray-500 dark:text-gray-400 text-sm hover:text-gray-700 dark:hover:text-gray-300 transition-colors py-2"
        >
          Skip for now
        </button>
      </div>

    </div>
  );
}
