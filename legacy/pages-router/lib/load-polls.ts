// DEPRECATED (architecture revision, 2026-10-16): no live importer (only legacy/pages-router/pages/polls); the Supabase poll stack it read (services/polls/queries.ts) is gone. Unbuilt.
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { getPollBySlug, getViewerVote, listPolls, type Poll } from "@/services/polls";

/**
 * SSR loaders for the polls surfaces. Every failure degrades to an empty page
 * rather than a 500: a poll index with nothing on it is a true statement, and
 * this route is public.
 */

export async function loadPollsIndex(limit = 48): Promise<{ polls: Poll[] }> {
  try {
    const client = createBackendServiceRoleClient();
    const { polls } = await listPolls(client, { limit, sort: "most" }, { withVoters: true });
    return { polls };
  } catch (error) {
    console.error("[load-polls] index failed:", error instanceof Error ? error.message : error);
    return { polls: [] };
  }
}

export interface PollDetailData {
  poll: Poll;
  votedOptionId: string | null;
  related: Poll[];
}

export async function loadPollDetail(
  slug: string,
  viewer: { profileId?: string | null } = {},
): Promise<PollDetailData | null> {
  try {
    const client = createBackendServiceRoleClient();
    const poll = await getPollBySlug(client, slug, { withVoters: true });
    if (!poll) return null;

    const votedOptionId = viewer.profileId
      ? await getViewerVote(client, poll.id, { profileId: viewer.profileId })
      : null;

    // Siblings on the same subject. Read off the same FK the poll itself uses,
    // so "more about this" cannot drift from what the poll is about.
    let related: Poll[] = [];
    const subject = poll.subject;
    if (subject) {
      const filters =
        subject.type === "podcast"
          ? { podcastId: subject.id }
          : subject.type === "speaker"
            ? { speakerId: subject.id }
            : { nominationId: subject.id };
      const { polls } = await listPolls(client, { ...filters, limit: 4 }, { withVoters: true });
      related = polls.filter((p) => p.id !== poll.id).slice(0, 3);
    }

    return { poll, votedOptionId, related };
  } catch (error) {
    console.error("[load-polls] detail failed:", error instanceof Error ? error.message : error);
    return null;
  }
}
