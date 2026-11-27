// ops-runner/src/podcastIndex/speakers/profiles.ts
// The profile shape speaker resolution reads: the app's person row plus
// categories (the category-overlap feature). categories is optional so a
// person a web pick returns (services/webPeopleSearch) fits without another read.
import type { PersonRow } from "@/services/profiles";

export interface ResolverProfile extends PersonRow {
  categories?: string[] | null;
}

export function profileName(p: Pick<PersonRow, "first_name" | "last_name">): string {
  return [p.first_name, p.last_name].filter(Boolean).join(" ").trim();
}

/** Reserved (imported) profiles and KOLs are public figures; a signed-up fan is not. */
export function isPublicFigure(p: Pick<PersonRow, "profile_type" | "node_type">): boolean {
  return p.profile_type === "reserved" || p.node_type === "kol";
}
