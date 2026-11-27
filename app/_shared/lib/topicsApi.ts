import { toast } from "@/components/ui/use-toast";
import { getUserInfo } from "@/utils/userStorage";
import type { Topic } from "@/interfaces/podcast";
import { createTopicAction, listTopics, setTopicVoteAction } from "./topicActions";

/**
 * The topic dialogs' calls (the podcast page's suggest dialog, the profile's Shape dialog): the
 * Server Actions in `topicActions.ts` over `services/topics`, with `useTopics`' toasts. The
 * dialogs keep their own list state. The viewer is the identity cookie; the signed-out toasts
 * here only spare a round trip.
 */

export type TopicSortOption = "most_upvoted" | "trending" | "most_recent";
export type TopicSurface = "podcast_page" | "nomination_page" | "profile_page";

export interface TopicsSubject {
  podcastId: string;
  speakerXHandle?: string;
  /** Canonical speaker identity; the only one an X-less speaker has. */
  speakerProfileId?: string;
}

const signedIn = () => !!getUserInfo()?.id;

/** One type's topics with the viewer's `has_voted`. Throws when the read fails. */
export async function fetchTopics(subject: TopicsSubject, type: "statement" | "question", sort: TopicSortOption): Promise<Topic[]> {
  const result = await listTopics({
    podcastId: subject.podcastId,
    speakerProfileId: subject.speakerProfileId || undefined,
    speakerXHandle: subject.speakerXHandle || undefined,
    type,
    sort,
  });
  if (!result.success) throw new Error(result.message || result.error || "Failed to fetch");
  return result.data ?? [];
}

/**
 * A new topic or question (`useTopics().createTopic`): without a `type` the server classifies
 * it. Returns the new topic, or null after a toast.
 */
export async function createTopic(
  input: TopicsSubject & { type?: "statement" | "question"; title: string; description?: string; surface: TopicSurface },
): Promise<Topic | null> {
  if (!signedIn()) {
    toast({ title: "Authentication required", description: "Please log in to create a topic.", variant: "destructive" });
    return null;
  }
  const result = await createTopicAction({
    podcastId: input.podcastId,
    speakerProfileId: input.speakerProfileId || undefined,
    speakerXHandle: input.speakerXHandle?.trim() || undefined,
    type: input.type,
    title: input.title,
    description: input.description || undefined,
    surface: input.surface,
  }).catch(() => null);
  if (!result?.success || !result.data) {
    toast({
      title: result?.error === "unattributable_speaker" ? "Couldn't add that" : "Error",
      description: result?.message || "Failed to create topic",
      variant: "destructive",
    });
    return null;
  }
  return result.data;
}

/**
 * An upvote added or removed (`useTopics().upvoteTopic` / `removeVote`). An upvote the server
 * already has counts as done. Returns whether the vote is now in the state asked for; a failure
 * toasts.
 */
export async function setTopicVote(topicId: string, vote: boolean, surface: TopicSurface): Promise<boolean> {
  if (!signedIn()) {
    if (vote) toast({ title: "Authentication required", description: "Please log in to upvote.", variant: "destructive" });
    return false;
  }
  const result = await setTopicVoteAction({ topicId, vote, surface }).catch(() => null);
  if (result?.success) return true;
  toast({ title: "Error", description: result?.message || (vote ? "Failed to upvote" : "Failed to remove vote"), variant: "destructive" });
  return false;
}
