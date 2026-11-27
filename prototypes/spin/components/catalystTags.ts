import { catalystResearchUrlFor, catalystsUrlFor } from "@/prototypes/nominate/components/liveData";
import type { SpinLanding } from "@/lib/spin/types";
export * from "@/lib/spin/catalystTags";


/** The retired catalysts routes for a pairing, which only the prototype still addresses. */
export function spinCatalystUrls(landing: SpinLanding, live: boolean): { list: string; research: string } | null {
  if (!live) return null;
  const identifier = landing.speaker.dlogosSlug || landing.speaker.xHandle;
  const list = catalystsUrlFor(landing.show.dlogosId, identifier);
  const research = catalystResearchUrlFor(landing.show.dlogosId, identifier);
  return list && research ? { list, research } : null;
}
