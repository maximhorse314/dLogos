import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";

export * from "@/lib/nominate/liveData";

/** The retired catalysts routes, which only the prototype's rails still address (the app uses `catalystActions.ts`). */
export function catalystsUrlFor(podcastId: string | null | undefined, identifier: string | null | undefined): string | null {
  const id = (identifier ?? "").trim().replace(/^@/, "");
  if (!podcastId || !id) return null;
  return `/api/v2/podcasts/${encodeURIComponent(podcastId)}/nominations/${encodeURIComponent(id)}/catalysts`;
}

export function catalystResearchUrlFor(podcastId: string | null | undefined, identifier: string | null | undefined): string | null {
  const base = catalystsUrlFor(podcastId, identifier);
  return base ? `${base}/research` : null;
}

export const catalystsUrl = (podcastId: string, speaker: LiveSpeaker): string | null => catalystsUrlFor(podcastId, speaker.slug || speaker.handle);
export const catalystResearchUrl = (podcastId: string, speaker: LiveSpeaker): string | null => catalystResearchUrlFor(podcastId, speaker.slug || speaker.handle);

/**
 * Ask for what sits next to this pair: same show, same speaker, ranked by the service. Only the
 * prototype's rails call the retired recommendations route; the App Router flow reads the service
 * on the server (`app/(standalone)/nominate/_lib/data.ts` `loadRecommendations`).
 */
export function recommendationsUrl(speaker: LiveSpeaker, show: LiveShow, limit = 8): string {
  const params = new URLSearchParams();
  if (show.id) params.set("podcast_ids", show.id);
  if (speaker.handle) params.set("x_handles", speaker.handle);
  params.set("limit", String(limit));
  return `/api/v2/nominations/recommended?${params.toString()}`;
}
