"use server";

import { refresh } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { AppError } from "@/lib/errors";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import type { Db } from "@/db/client";
import { castVote, getViewerVotes, isValidPollSlug } from "@/services/polls";
import { livePollNumbers, pollBySlugCached } from "./reads";

/**
 * THE POLL VOTE (every App Router poll card): `castVote` behind `guard`. A signed-in fan votes as
 * their profile (the verified cookie); a signed-out one with this browser's anon key
 * (client-supplied: a poll is a directional signal). Under the former vote route's per-IP limit;
 * `polls.voted` is captured on the server only when a vote was recorded. The answer carries the
 * poll's settled counts, so the card reconciles without a reload; a recorded vote also refreshes the
 * client router (`refresh()`: its cached pages hold the counts and votes from before it,
 * docs/playbooks/caching.md §11 rule 1).
 */

const VoteInput = z.object({
  slug: z.string().refine(isValidPollSlug),
  optionId: z.string().uuid(),
  anonId: z.string().min(8).max(128).nullable(),
  surface: z.enum(["polls_index", "polls_permalink", "polls_permalink_related"]),
});

export interface VoteResult {
  recorded: boolean;
  optionId: string;
  votes: number;
  options: Record<string, number>;
}

/** A refusal before the service runs, worded for the card. */
function refused(code: "unavailable" | "not_found", message: string): AppError {
  const error = new AppError(code);
  error.userMessage = message;
  error.handled = true;
  return error;
}

export async function votePoll(raw: unknown): Promise<Envelope<VoteResult>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: VoteInput,
      limit: { key: "/api/v2/polls/[slug]/vote", max: 30 },
      messages: { invalid_input: "That vote couldn't be read." },
    });
    const profileId = viewer?.profile_id ?? null;
    const anonId = profileId ? null : input.anonId;
    const read = await pollBySlugCached(input.slug);
    if (!read) throw refused("unavailable", "We couldn't record your vote right now. Please try again.");
    const poll = read.poll;
    if (!poll) throw refused("not_found", "That poll isn't available.");

    const cast = await callService(castVote, { pollId: poll.id, optionId: input.optionId, profileId, anonId }, (r) => {
      if (!r.ok) {
        return { message: r.error.code === "internal" ? "Couldn't record your vote. Please try again." : undefined };
      }
      if (r.data.recorded) {
        after(() =>
          captureServerEvent(ANALYTICS_EVENTS.polls.voted, {
            poll_id: poll.id,
            poll_slug: poll.slug,
            option_id: r.data.optionId,
            kind: poll.kind,
            archetype: poll.archetype,
            subject_type: poll.subject?.type ?? null,
            surface: input.surface,
            signed_in: Boolean(profileId),
          }),
        );
      }
      return { message: r.data.recorded ? "Your vote is in." : "You had already voted in this poll." };
    });
    if (cast.data.recorded) refresh();
    const numbers = await livePollNumbers([poll.id], { profileId: null, anonId: null }).catch(() => null);
    const counts = numbers?.counts[poll.id];
    return ok({ data: { ...cast.data, votes: counts?.votes ?? poll.votesCount, options: counts?.options ?? {} }, message: cast.message });
  } catch (error) {
    return toEnvelope(error);
  }
}

const PollIds = z.array(z.string().uuid()).max(100);

/**
 * THE VIEWER'S OWN VOTES on the polls `/polls` shows ("your vote"), read after hydration by
 * `PollViewerVotes` when the hint says signed in: the page is built at deploy, the same for
 * everyone. Empty signed out. (A poll's own page reads them in its viewer hole.)
 */
export async function loadPollViewerVotes(raw: unknown): Promise<Record<string, string>> {
  try {
    const { input, viewer } = await guard(raw, { schema: PollIds, limit: { key: "poll-viewer-votes", max: 60 } });
    if (!viewer) return {};
    const voter = { profileId: viewer.profile_id, anonId: null };
    const { data } = await callService((db: Db) => getViewerVotes(db, input, voter), undefined);
    return Object.fromEntries(data);
  } catch {
    // Best-effort "your vote" marks: no marks on a refusal or a failed read (reported by callService).
    return {};
  }
}
