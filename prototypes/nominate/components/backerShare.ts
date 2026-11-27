import type { ShareSlide } from "@/lib/nominate/shareCard";

export { withCardParam } from "@/lib/nominate/backerShare";

/**
 * Frozen prototype copy (CLAUDE.md rule 16). Fan cards are drawn on the server now and the
 * prototype has no way to ask for them, so only an uploaded card names itself on the link.
 */
export function rallyCardParam(slide: ShareSlide | null | undefined, ..._rest: unknown[]): string | null {
  return slide?.kind === "custom" ? `c${slide.slot}` : null;
}
