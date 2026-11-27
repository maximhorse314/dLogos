import { createBackendSupabaseClient } from "@/services/backendAuthService";
import { getDb, hasDb } from "@/db/client";
import { getGuestShareSubject } from "@/services/podcastNominations";
import { getGuestShareSubjectLegacy } from "@/services/podcastNominations/legacy";
import { formatTwitterHandle } from "@/utils/utils";
import type { ShareToneId } from "@/lib/share-templates/types";
import { imageUrlOr } from "@/lib/images/renderable";

export interface GuestShareProps {
  guestName: string;
  podcastName: string;
  voteCount: number;
  guestImageUrl?: string;
  podcastImageUrl?: string;
  toneId: ShareToneId;
  customText?: string;
}

/**
 * `pages/og.tsx`'s `fetchGuestShare`: the podcast by slug and the nomination by handle
 * (`services/podcastNominations` `getGuestShareSubject`; without `DATABASE_URL_POOLER`, the
 * original reads through `get_podcast_nomination_votes`, deprecated name, reads
 * `nomination_signatures`), with the same projections and fallbacks. `null` is a 404, as
 * `notFound: true` was, and so is a failed read (the original ignored its read errors).
 */
export async function loadGuestShare(
  podcastSlug: string,
  xHandle: string,
  toneId: ShareToneId,
  customText: string | undefined,
): Promise<GuestShareProps | null> {
  const query = { podcastSlug, xHandle: formatTwitterHandle(xHandle) };
  const result = hasDb() ? await getGuestShareSubject(await getDb(), query) : await getGuestShareSubjectLegacy(createBackendSupabaseClient(), query);
  const subject = result.body.data;
  if (!subject?.nomination) return null;

  const { podcast, nomination } = subject;
  const nominee = nomination.nominee;
  const guestName = [nominee?.first_name, nominee?.last_name].filter(Boolean).join(" ") || xHandle.replace(/^@/, "");

  return {
    guestName,
    podcastName: podcast.name,
    voteCount: nomination.votes_count ?? 0,
    toneId,
    ...(customText && { customText }),
    ...(nominee?.image_url && { guestImageUrl: imageUrlOr(nominee.image_url) }),
    ...(podcast.image_url && { podcastImageUrl: imageUrlOr(podcast.image_url) }),
  };
}
