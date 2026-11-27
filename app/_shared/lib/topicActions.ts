"use server";

import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import type { Envelope } from "@/types/api";
import type { Topic } from "@/interfaces/podcast";
import type { Db } from "@/db/client";
import { ANALYTICS_EVENTS } from "@/constants/analyticsEvents";
import { captureServerEvent } from "@/lib/analytics/server";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { isAppError } from "@/lib/errors";
import { callService } from "@/lib/services/callService";
import { createTopic, listTopicsWithStats, unvoteTopic, voteTopic, type NewTopic } from "@/services/topics";
import { formatTwitterHandle, isValidTwitterHandle } from "@/utils/utils";
import type { PageActionResult } from "./actionResult";

/**
 * Topic reads and writes shared by every page with a Shape section, over `services/topics`, each
 * under the former topics route's rate limit (`<ip>:<path>`). The creator / voter is the identity
 * cookie (`guard` `auth: "viewer"`).
 */

const uuid = z.string().uuid();
const TopicSurface = z.enum(["podcast_page", "nomination_page", "profile_page"]);
type TopicSurface = z.infer<typeof TopicSurface>;
const CREATE_FAILED = "Couldn't add your suggestion — please try again.";

/** A handle the topics accept, or null: a guest's URL key is a slug when they have no X account. */
function validHandle(handle?: string | null): string | null {
  const formatted = formatTwitterHandle(handle ?? undefined);
  return formatted && isValidTwitterHandle(formatted) ? formatted : null;
}

/** The creation capture, from every surface (`nominations_v1:topic_created`). */
function captureCreated(topic: { type: string }, podcastId: string, hasSpeaker: boolean, surface: TopicSurface) {
  after(() => captureServerEvent(ANALYTICS_EVENTS.nominations.topicCreated, { type: topic.type, podcast_id: podcastId, has_speaker: hasSpeaker, surface }));
}

export interface SuggestTopicTarget {
  podcastId: string;
  /** Null on a podcast page: a show-level topic, no guest. */
  speakerProfileId: string | null;
  speakerXHandle: string | null;
  /** The page to revalidate so the new row is in the list on close. */
  path: string;
}

export interface SuggestTopicState {
  status: "idle" | "success" | "error";
  message: string;
}

const SuggestInput = z.object({
  title: z.string().trim().min(1).max(500),
  description: z.string().trim().max(2000),
  type: z.enum(["statement", "question"]).nullable(),
  podcastId: uuid,
  speakerProfileId: uuid.nullable(),
  speakerXHandle: z.string().trim().max(100).nullable(),
  path: z.string().startsWith("/").max(500),
});

/**
 * "Suggest a topic or question" (the suggest dialog, `useFormState`): `createTopic`, classified
 * on the server without a `type`. Bound with the page's target by the dialog.
 */
export async function suggestTopic(target: SuggestTopicTarget, _prev: SuggestTopicState, formData: FormData): Promise<SuggestTopicState> {
  try {
    const type = formData.get("type");
    const { input, viewer } = await guard(
      {
        ...target,
        title: String(formData.get("title") ?? ""),
        description: String(formData.get("description") ?? ""),
        type: type === "statement" || type === "question" ? type : null,
      },
      {
        schema: SuggestInput,
        auth: "viewer",
        limit: { key: "/api/v2/topics", max: 20 },
        messages: { invalid_input: "Please enter a topic or question.", sign_in: "Please log in to suggest a topic." },
      },
    );
    const handle = input.speakerXHandle ? validHandle(`@${input.speakerXHandle.replace(/^@/, "")}`) : null;
    const topic: NewTopic = {
      creatorId: viewer!.profile_id,
      podcastId: input.podcastId,
      title: input.title,
      ...(input.type ? { type: input.type } : {}),
      description: input.description || null,
      ...(input.speakerProfileId ? { speakerProfileId: input.speakerProfileId } : { speakerXHandle: handle }),
    };
    const reply = await callService(createTopic, topic, (r) => {
      if (!r.ok) return { message: CREATE_FAILED };
      captureCreated(r.data, input.podcastId, !!(input.speakerProfileId || handle), input.speakerProfileId || handle ? "nomination_page" : "podcast_page");
      // The dialog's list is the page's: the new row shows on close (tech debt: actions.md §2 says no invalidation).
      revalidatePath(input.path);
      return { message: "Thanks — your suggestion is in." };
    });
    return { status: "success", message: reply.message ?? "Thanks — your suggestion is in." };
  } catch (error) {
    const envelope = toEnvelope(error);
    return { status: "error", message: envelope.message ?? CREATE_FAILED };
  }
}

const VoteInput = z.object({ topicId: uuid, vote: z.boolean(), surface: TopicSurface });
const VOTE_GUARD = {
  schema: VoteInput,
  auth: "viewer" as const,
  limit: { key: "/api/v2/topics/votes", max: 30 },
  messages: { invalid_input: "Couldn't update your vote.", sign_in: "Please log in to upvote." },
};

/** The upvote's write: added or removed; already in the state asked for is done. */
const writeVote = (vote: boolean): ((db: Db, input: { topicId: string; voterId: string }) => Promise<{ voted: boolean }>) => (vote ? voteTopic : unvoteTopic);

/** Both vote actions' effects: the capture (`nominations_v1:topic_upvote`) and the message. */
function voteEffects(input: z.infer<typeof VoteInput>) {
  return (r: { ok: boolean }) => {
    if (!r.ok) return { message: input.vote ? "Failed to upvote" : "Failed to remove vote" };
    after(() => captureServerEvent(ANALYTICS_EVENTS.nominations.topicUpvote, { action: input.vote ? "add" : "remove", topic_id: input.topicId, surface: input.surface }));
    return { data: { voted: input.vote }, message: input.vote ? "Upvoted." : "Vote removed." };
  };
}

/**
 * A topic / question upvote from a page's `data-action` click host (`runPageAction`): the same
 * write as `setTopicVoteAction`, answered as a `PageActionResult` (a sign-in dialog when signed out).
 */
export async function toggleTopicVote(topicId: string | undefined, hasVoted: boolean, surface: "nomination_page" | "podcast_page"): Promise<PageActionResult> {
  try {
    const { input, viewer } = await guard({ topicId, vote: !hasVoted, surface }, VOTE_GUARD);
    await callService(writeVote(input.vote), { topicId: input.topicId, voterId: viewer!.profile_id }, voteEffects(input));
    return { success: true };
  } catch (error) {
    const envelope = toEnvelope(error);
    if (isAppError(error) && error.code === "sign_in") {
      return { ...envelope, authPrompt: { title: "Sign in to upvote", description: "Create an account or sign in to shape the conversation." } };
    }
    return { success: false, message: envelope.message ?? "Couldn't update your vote — please try again.", error: envelope.error };
  }
}

/** A topic / question upvote added or removed (the dialogs), captured on the server. */
export async function setTopicVoteAction(raw: unknown): Promise<Envelope<{ voted: boolean }>> {
  try {
    const { input, viewer } = await guard(raw, VOTE_GUARD);
    const reply = await callService(writeVote(input.vote), { topicId: input.topicId, voterId: viewer!.profile_id }, voteEffects(input));
    return ok(reply as { data: { voted: boolean }; message?: string });
  } catch (error) {
    return toEnvelope(error);
  }
}

const TopicsSubject = z.object({
  podcastId: uuid,
  speakerProfileId: uuid.optional(),
  speakerXHandle: z.string().trim().max(100).optional(),
});

const ListInput = TopicsSubject.extend({
  type: z.enum(["statement", "question"]),
  sort: z.enum(["most_upvoted", "trending", "most_recent"]),
});

/** One type's topics for a (podcast, speaker) pair, first 50, with the viewer's `has_voted`. */
export async function listTopics(raw: unknown): Promise<Envelope<Topic[]>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: ListInput,
      limit: { key: "/api/v2/topics", max: 30 },
      messages: { invalid_input: "We couldn't load the topics." },
    });
    const { podcastId, speakerProfileId, speakerXHandle, type, sort } = input;
    const query = {
      podcastId,
      speakerProfileId: speakerProfileId ?? null,
      speakerXHandle: validHandle(speakerXHandle),
      type,
      sort,
      trendingDays: 7,
      limit: 50,
      offset: 0,
      userId: viewer?.profile_id ?? null,
    };
    const reply = await callService(listTopicsWithStats, query, (r) => (r.ok ? { data: r.data as unknown as Topic[] } : { message: "We couldn't load the topics." }));
    return ok(reply as { data: Topic[]; message?: string });
  } catch (error) {
    return toEnvelope(error);
  }
}

const CreateInput = TopicsSubject.extend({
  type: z.enum(["statement", "question"]).optional(),
  title: z.string().trim().min(1).max(500),
  description: z.string().trim().max(2000).optional(),
  surface: TopicSurface,
});

/** A new topic or question (the dialogs); without a `type` the server classifies it. The creator is the identity cookie. */
export async function createTopicAction(raw: unknown): Promise<Envelope<Topic>> {
  try {
    const { input, viewer } = await guard(raw, {
      schema: CreateInput,
      auth: "viewer",
      limit: { key: "/api/v2/topics", max: 20 },
      messages: { invalid_input: "Please enter a topic or question.", sign_in: "Please log in to create a topic." },
    });
    const { podcastId, speakerProfileId, speakerXHandle, type, title, description, surface } = input;
    const handle = validHandle(speakerXHandle);
    // Fail closed: a speaker reference that is neither a handle nor a profile id would save the topic un-attributed.
    if (speakerXHandle && !handle && !speakerProfileId) {
      return { success: false, data: null, error: "unattributable_speaker", message: "We couldn't attribute this to the guest. Please refresh and try again." };
    }
    const topic: NewTopic = {
      creatorId: viewer!.profile_id,
      podcastId,
      title,
      ...(type ? { type } : {}),
      description: description || null,
      ...(speakerProfileId ? { speakerProfileId } : { speakerXHandle: handle }),
    };
    const reply = await callService(createTopic, topic, (r) => {
      if (!r.ok) return { message: CREATE_FAILED };
      captureCreated(r.data, podcastId, !!(speakerProfileId || handle), surface);
      return {
        data: r.data as unknown as Topic,
        message: r.data.type === "question" ? "Your question has been added to the list." : "Your topic has been added to the list.",
      };
    });
    return ok(reply as { data: Topic; message?: string });
  } catch (error) {
    return toEnvelope(error);
  }
}
