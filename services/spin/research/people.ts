import { bareHandle, matchName } from "@/services/profiles/identity";

/**
 * Who a researched person is on dLogos: a profile of THIS database, found through the search
 * service and, when creation is on, minted from the web (`PeopleLookup`, built by `generate.ts`
 * over the services: no HTTP to our own routes or to production, service map X8).
 */

/** A researched person with a real dLogos page, as the pool stores them. */
export interface PoolPerson {
  id: string;
  slug: string;
  name: string;
  imageUrl: string;
  xHandle: string | null;
  followers: number;
}

/** A profile as the lookups return it (`imageUrl` render-ready, or null without a photo). */
export interface ProfileCandidate {
  id: string;
  slug: string | null;
  name: string;
  xHandle: string | null;
  imageUrl: string | null;
  followers: number;
}

/** What minting a page from the web answered (`webPeopleSearch` `mintPersonByName`). */
export type MintAnswer =
  | { status: "created" | "existing"; profile: ProfileCandidate; searchedName: string }
  | { status: "needs_review"; matches: string[] }
  | { status: "no_results" };

export interface PeopleLookup {
  /** dLogos profiles a name search finds. */
  searchPeople(name: string): Promise<ProfileCandidate[]>;
  /** Find or mint this person's page from a web search. */
  mintFromWeb(name: string): Promise<MintAnswer>;
}

function toPerson(row: ProfileCandidate): PoolPerson | null {
  if (!row.id || !row.slug || !row.name.trim() || !row.imageUrl) return null;
  return { id: row.id, slug: row.slug, name: row.name.trim(), imageUrl: row.imageUrl, xHandle: bareHandle(row.xHandle) || null, followers: row.followers };
}

/**
 * Below this many followers an exact-name match is too likely to be a stray scraped row rather
 * than the famous person. A handle match skips the floor.
 */
export const MIN_FOLLOWERS_BY_NAME = 20000;

/**
 * Pick the profile that IS this person. Pure: a handle match wins; otherwise an exact full-name
 * match with enough followers, the biggest if there are several. Anything looser is refused: a
 * card must never put a real vote behind the wrong person.
 */
export function choosePerson(rows: readonly ProfileCandidate[], name: string, handle: string | null | undefined): PoolPerson | null {
  const people = rows.map(toPerson).filter((p): p is PoolPerson => p !== null);
  const wantHandle = bareHandle(handle);
  if (wantHandle) {
    const byHandle = people.find((p) => p.xHandle === wantHandle);
    if (byHandle) return byHandle;
  }
  const wantName = matchName(name);
  const byName = people.filter((p) => matchName(p.name) === wantName && p.followers >= MIN_FOLLOWERS_BY_NAME).sort((a, b) => b.followers - a.followers);
  return byName[0] ?? null;
}

export async function resolvePerson(lookup: PeopleLookup, name: string, handle: string | null | undefined): Promise<PoolPerson | null> {
  return choosePerson(await lookup.searchPeople(name), name, handle);
}

/** Minting is off unless `SPIN_CREATE_SPEAKERS=1`: an unknown person is dropped instead. */
export const CREATE_ENABLED_ENV = "SPIN_CREATE_SPEAKERS";
export const creationEnabled = (env: NodeJS.ProcessEnv = process.env): boolean => env[CREATE_ENABLED_ENV] === "1";

export type CreateOutcome =
  | { status: "created" | "existing"; person: PoolPerson }
  | { status: "needs_review"; matches: string[] }
  | { status: "refused"; reason: string };

/**
 * What a mint answered, as an outcome the pipeline can act on. Pure. `needs_review` is never
 * resolved here (a guess would put a real vote behind the wrong person), and the page must carry
 * the researched NAME: the web search picks its own top result, and a different someone is a miss.
 */
export function readOutcome(name: string, answer: MintAnswer): CreateOutcome {
  if (answer.status === "needs_review") return { status: "needs_review", matches: answer.matches };
  if (answer.status === "no_results") return { status: "refused", reason: "the web search found nobody" };
  if (matchName(answer.profile.name || answer.searchedName) !== matchName(name)) {
    return { status: "refused", reason: `the search found ${answer.profile.name || "somebody else"}` };
  }
  const person = toPerson(answer.profile);
  return person ? { status: answer.status, person } : { status: "refused", reason: "the new page has no photo yet" };
}

/** Find or mint this person's dLogos page; `refused` (nothing written) when creation is off. */
export async function ensureSpeaker(lookup: PeopleLookup, name: string, env: NodeJS.ProcessEnv = process.env): Promise<CreateOutcome> {
  if (!creationEnabled(env)) return { status: "refused", reason: "creation is off" };
  return readOutcome(name, await lookup.mintFromWeb(name));
}
