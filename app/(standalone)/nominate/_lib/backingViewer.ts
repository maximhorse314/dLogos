import { loadViewerProfile } from "@/app/_shared/lib/viewer/reads";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { loadOwnSignature } from "./data";

/** What a money step knows about a signed-in fan: who they are, and whether their vote on the pair exists. */
export interface BackingViewer {
  firstName: string;
  lastName: string;
  email: string;
  hasVoted: boolean;
}

/** The signed-in fan on the pledge and boost steps (their viewer part; Server Actions only). */
export async function loadBackingViewer(
  viewer: { profileId: string; email: string },
  sig: string | null,
  show: LiveShow,
  speaker: LiveSpeaker,
): Promise<BackingViewer> {
  const [profile, own] = await Promise.all([loadViewerProfile(viewer.profileId), loadOwnSignature(sig, show, speaker, viewer)]);
  return { firstName: profile?.first_name ?? "", lastName: profile?.last_name ?? "", email: viewer.email, hasVoted: Boolean(own) };
}
