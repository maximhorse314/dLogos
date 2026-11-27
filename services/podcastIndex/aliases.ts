import { and, eq, inArray, isNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { profileAliases, profiles } from "@/db/schema";
import { nameNorm } from "@/schemas/podcast-index";
import { speakerProfileColumns } from "./speakers";
import type { AliasKind, AliasMatch, SpeakerProfile } from "./speakerTypes";

/**
 * THE NAMES A PERSON IS KNOWN BY (`profile_aliases`): on one show ("Jamie" on The Joe Rogan
 * Experience) or everywhere. The speakers job scores a voice against them; an admin's link writes
 * one, so the same name is never reviewed twice.
 */

/** What a reviewed name teaches: a single word is a first name on that show; a full name is the person's own or a nickname. */
export function aliasKindFor(alias: string, profileName: string): AliasKind {
  const a = nameNorm(alias);
  if (!a.includes(" ")) return "first_name_on_show";
  return a === nameNorm(profileName) ? "confirmed" : "nickname";
}

const aliasColumns = { alias: profileAliases.alias, alias_norm: profileAliases.aliasNorm, profile: speakerProfileColumns };
const toMatch = (r: { alias: string; alias_norm: string; profile: unknown }): AliasMatch => ({ alias: r.alias, alias_norm: r.alias_norm, profile: r.profile as SpeakerProfile });

/** The names people go by on this show. */
export async function listShowAliases(db: Db, { podcastId }: { podcastId: string }): Promise<AliasMatch[]> {
  const rows = await db.select(aliasColumns).from(profileAliases).innerJoin(profiles, eq(profiles.id, profileAliases.profileId)).where(eq(profileAliases.podcastId, podcastId));
  return rows.map(toMatch);
}

/** The global aliases (no show) among these folded names. */
export async function listGlobalAliases(db: Db, { aliasNorms }: { aliasNorms: string[] }): Promise<AliasMatch[]> {
  if (aliasNorms.length === 0) return [];
  const rows = await db
    .select(aliasColumns)
    .from(profileAliases)
    .innerJoin(profiles, eq(profiles.id, profileAliases.profileId))
    .where(and(isNull(profileAliases.podcastId), inArray(profileAliases.aliasNorm, Array.from(new Set(aliasNorms)))));
  return rows.map(toMatch);
}

/** A name this person goes by on this show, learned from a review; an alias already there is left as it is. */
export async function addShowAlias(
  db: Db,
  { profileId, podcastId, alias, aliasNorm, kind }: { profileId: string; podcastId: string; alias: string; aliasNorm: string; kind: AliasKind },
): Promise<void> {
  await db.insert(profileAliases).values({ profileId, podcastId, alias, aliasNorm, kind, source: "review" }).onConflictDoNothing();
}
