// ops-runner/src/podcastIndex/speakers/eligibility.ts
// Spec §6.2 Step 5: who may be sent to the web search and, through it, become
// a new profile. The evidence quote is verified for every named label by
// construction (naming.ts), so it is not re-checked here.
import { APPEARANCE_ROLES, type SpeakerRole } from "@/schemas/podcast-index";
import { isJunkName } from "./text";

export interface EligibilityInput {
  role: SpeakerRole;
  name: string | null;
  spokenNorm: string | null;
  fullName: boolean;
  speakingMs: number;
  /** The full name appears in the title or description. */
  credited: boolean;
}

/** Any show's guest (a fan's Generate on a show we do not track included): every named guest is linked or identified. */
export function identifyEligible(row: EligibilityInput, minSpeakingMs: number): boolean {
  if (!row.name || !row.spokenNorm) return false;
  if (!APPEARANCE_ROLES.includes(row.role)) return false;
  if (!row.fullName || row.spokenNorm.split(" ").length < 2 || isJunkName(row.name)) return false;
  return row.speakingMs >= minSpeakingMs || row.credited;
}
