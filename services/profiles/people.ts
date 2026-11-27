import { and, eq, or, sql } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { storeProfilePhoto } from "@/services/profilePhotoService";
import { fetchWikipediaImages, fetchWikipediaImagesByName } from "@/services/webPeopleSearch/enrich";
import { verifyWebPersonXHandle } from "@/services/webPeopleSearch/verifyX";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";
import { toHandle } from "./identity";
import { personColumns, resolvePerson } from "./resolve";
import type { PersonRow } from "./types";
import { nameIs } from "./names";

/**
 * MAKING A PERSON: the reserved profiles dLogos creates for people who have no account (a host
 * typed into the hub, a web-search pick). One core, `findOrCreatePerson`: an X handle that already
 * has a profile answers that profile; otherwise a reserved profile is inserted (`kol` unless the
 * caller says `fan`; its slug from the `profiles_auto_slug` trigger) and a lost insert race answers
 * the winner. A person is identified by profile id and referenced by slug; `username` (a user
 * account's legacy alias) is never written here. Indexing the new person for search is the caller's
 * effect.
 */

/** What a new person is made from. Optional columns are left to their defaults when absent. */
export interface NewPerson {
  name: string;
  xHandle?: string | null;
  imageUrl?: string | null;
  bio?: string | null;
  socialLinks?: { name: string; url: string }[];
  webSearchMetadata?: Record<string, unknown>;
  /** `kol` (the default: a public figure) or `fan` (e.g. a catalyst under 10k followers). */
  nodeType?: "kol" | "fan";
  /** From the X profile, when the caller read it. */
  xFollowerCount?: number;
}

/** "First Last" as profiles store it: the first word, then the rest. */
function splitName(name: string): { firstName: string | null; lastName: string | null } {
  const [first = "", ...rest] = name.trim().replace(/\s+/g, " ").split(" ");
  return { firstName: first || null, lastName: rest.join(" ") || null };
}

const pgCode = (error: unknown): string | undefined => {
  const e = error as { code?: string; cause?: { code?: string } } | null;
  return e?.code ?? e?.cause?.code;
};

/** The core: the person an X handle already names, else a new reserved profile. */
export async function findOrCreatePerson(db: Db, input: NewPerson): Promise<{ person: PersonRow; created: boolean }> {
  const xHandle = toHandle(input.xHandle);
  if (xHandle) {
    const existing = await resolvePerson(db, xHandle);
    if (existing?.x_handle === xHandle) return { person: existing, created: false };
  }
  try {
    const [row] = await db
      .insert(profiles)
      .values({
        ...splitName(input.name),
        xHandle,
        imageUrl: input.imageUrl || null,
        bio: input.bio || null,
        profileType: "reserved",
        nodeType: input.nodeType ?? "kol",
        ...(input.xFollowerCount !== undefined ? { xFollowerCount: input.xFollowerCount } : {}),
        ...(input.socialLinks ? { socialLinks: input.socialLinks } : {}),
        ...(input.webSearchMetadata ? { webSearchMetadata: input.webSearchMetadata } : {}),
        slug: sql`null`,
      })
      .returning(personColumns);
    return { person: row as PersonRow, created: true };
  } catch (error) {
    if (!xHandle || pgCode(error) !== "23505") throw error;
    const winner = await resolvePerson(db, xHandle);
    if (!winner) throw error;
    return { person: winner, created: false };
  }
}

/**
 * Public figures (reserved people and KOLs) whose first and last names are exactly these, any case:
 * at most ten. Candidates for a name a model or a person typed; the caller decides whether one fits.
 */
export async function findPublicFiguresByName(db: Db, { firstName, lastName }: { firstName: string; lastName: string }): Promise<PersonRow[]> {
  const rows = await db
    .select(personColumns)
    .from(profiles)
    .where(and(nameIs(firstName, lastName), or(eq(profiles.profileType, "reserved"), eq(profiles.nodeType, "kol"))))
    .limit(10);
  return rows as PersonRow[];
}

/** A host card's "Add manually" (Admin Hub): the person for a name, an optional X handle and photo. */
export async function createHostProfile(
  db: Db,
  input: { name: string; xHandle?: string | null; imageUrl?: string | null },
): Promise<{ person: PersonRow; created: boolean }> {
  return findOrCreatePerson(db, input);
}

const SOCIAL_NAME: Partial<Record<string, string>> = {
  x: "X",
  linkedin: "LinkedIn",
  instagram: "Instagram",
  wikipedia: "Wikipedia",
  wikidata: "Wikidata",
  github: "GitHub",
  youtube: "YouTube",
  website: "Website",
}; // the Wikidata-import convention (scripts/import-wikidata-speakers buildSocialLinks)

const socialLinksOf = (sources: CachedWebPerson["profiles"]) =>
  sources.filter((p) => SOCIAL_NAME[p.platform]).map((p) => ({ name: SOCIAL_NAME[p.platform]!, url: p.url }));

const wikidataIdOf = (sources: CachedWebPerson["profiles"]) => sources.find((p) => p.platform === "wikidata")?.url.match(/\/(Q\d+)\b/)?.[1] ?? null;

/** The answer to a web-search pick: the person made or found, or the same-name people to choose from. */
export interface PersonFromWeb {
  created: boolean;
  profile: PersonRow | null;
  existing_candidates?: PersonRow[];
}

/**
 * A web-search pick as a person. Deduped by X handle, then Wikidata id; without `force`, people
 * with the same name come back as candidates instead of a duplicate. The model's X handle is
 * verified before it becomes identity (dropped when X has no such account or it is someone else's;
 * kept when the lookup itself fails). The photo is stored best-effort (Wikipedia, then the verified
 * X avatar, then the model's URL).
 */
export async function createPersonFromWeb(
  db: Db,
  { person, provenance, force = false }: { person: CachedWebPerson; provenance: { query: string; provider: string }; force?: boolean },
): Promise<PersonFromWeb> {
  const xSource = person.profiles.find((p) => p.platform === "x");
  let xHandle = toHandle(xSource?.handle ?? xSource?.url.match(/(?:x|twitter)\.com\/([A-Za-z0-9_]{1,15})/)?.[1] ?? null);
  if (xHandle) {
    const existing = await resolvePerson(db, xHandle);
    if (existing?.x_handle === xHandle) return { created: false, profile: existing };
  }

  const qid = wikidataIdOf(person.profiles);
  if (qid) {
    const [byWikidata] = await db.select(personColumns).from(profiles).where(sql`${profiles.wikidataMetadata}->>'wikidata_id' = ${qid}`).limit(1);
    if (byWikidata) return { created: false, profile: byWikidata as PersonRow };
  }

  const { firstName, lastName } = splitName(person.name);
  if (!force && firstName) {
    const candidates = await db
      .select(personColumns)
      .from(profiles)
      .where(nameIs(firstName, lastName))
      .limit(5);
    if (candidates.length > 0) return { created: false, profile: null, existing_candidates: candidates as PersonRow[] };
  }

  let verification: string | null = null;
  let verifiedAvatar: string | null = null;
  let verifiedFollowers: number | undefined;
  let sources = person.profiles;
  if (xHandle) {
    const verdict = await verifyWebPersonXHandle(xHandle, person.name);
    verification = verdict.status;
    if (verdict.status === "not_found" || verdict.status === "name_mismatch") {
      xHandle = null;
      sources = person.profiles.filter((p) => p.platform !== "x");
    } else if (verdict.status === "verified") {
      verifiedAvatar = verdict.avatarUrl;
      verifiedFollowers = verdict.followers;
    }
  }

  const { person: made, created } = await findOrCreatePerson(db, {
    name: person.name,
    xHandle,
    bio: person.headline,
    // The check read X already: its count sets the node type (the trigger), so no second X lookup.
    xFollowerCount: verifiedFollowers,
    socialLinks: socialLinksOf(sources),
    webSearchMetadata: {
      query: provenance.query,
      person_key: person.person_key,
      provider: provenance.provider,
      searched_at: new Date().toISOString(),
      source_profiles: person.profiles,
      x_handle_verification: verification,
    },
  });
  if (!created) return { created: false, profile: made };

  const wiki = person.profiles.find((p) => p.platform === "wikipedia");
  const images = await (wiki ? fetchWikipediaImages(wiki.url) : fetchWikipediaImagesByName(person.name)).catch(() => ({ original: null }));
  const urls = [images.original, verifiedAvatar, person.image_url].filter((u): u is string => Boolean(u));
  const stored = urls.length ? await storeProfilePhoto({ urls, pathStem: `web/${made.slug}` }) : null;
  if (!stored) return { created: true, profile: made };
  const [withPhoto] = await db.update(profiles).set({ imageUrl: stored }).where(eq(profiles.id, made.id)).returning(personColumns);
  return { created: true, profile: (withPhoto as PersonRow | undefined) ?? made };
}
