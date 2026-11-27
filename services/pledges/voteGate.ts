import { eq } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { getViewerSignature } from "@/services/votes";

/**
 * P5-R2's VOTE GATE: has this backer voted on this nomination? The votes service answers
 * (`getViewerSignature`) on BOTH identity axes, because a fan who voted shallow-signed-in under one
 * address and later pledges signed in under another has a real signature this gate must find: their
 * profile, or the profile's own address. Fails closed in the only direction that matters: a read
 * error throws (a 500), never "they have not voted", which would send a fan who HAS voted off to vote.
 */
export async function hasBackerVoted(db: Db, input: { podcastId: string; nomineeProfileId: string; profileId: string }): Promise<boolean> {
  const [profile] = await db.select({ email: profiles.email }).from(profiles).where(eq(profiles.id, input.profileId)).limit(1);
  const signature = await getViewerSignature(db, {
    pair: { podcastId: input.podcastId, nomineeProfileId: input.nomineeProfileId },
    viewer: { profileId: input.profileId, email: profile?.email ?? null },
  });
  return signature !== null;
}
