import type { Db } from "@/db/client";
import { AppError, isAppError } from "@/lib/errors";
import { createPersonFromWeb } from "@/services/profiles/people";
import type { PersonRow } from "@/services/profiles";
import { readSearch } from "./cache";
import { searchWebPeople, webPeopleSearchEnabled } from "./search";
import type { CachedWebPerson, CreateFromWebData, WebPeopleSearchResult, WebSearchProvider, WebSearchSurface } from "./types";

/**
 * MINTING A PERSON FROM THE WEB. The caller names a cached search and a person in it, never a
 * person: the result is re-read server-side, so a client cannot invent someone to create.
 * `existing_candidates` (profiles that may already be this person) is an outcome the caller must
 * not guess past. Creation is `profiles.createPersonFromWeb`; indexing a created person for search
 * (`search.indexPerson`) is the caller's effect.
 */

/** A pick from a search the visitor ran (the nominate flow, the search panel). */
export async function mintPersonFromPick(db: Db, { searchId, personKey, force }: { searchId: string; personKey: string; force?: boolean }): Promise<CreateFromWebData> {
  if (!webPeopleSearchEnabled()) throw new AppError("web_people_search_disabled");
  const search = await readSearch(db, searchId);
  if (!search) throw new AppError("web_search_not_found");
  // An expired cache: the client re-runs the search.
  if (Date.parse(search.expires_at) < Date.now()) throw new AppError("web_search_expired");
  const person = search.results.find((p) => p.person_key === personKey);
  if (!person) throw new AppError("web_search_not_found");
  return createPersonFromWeb(db, { person, provenance: { query: search.query_normalized, provider: search.provider }, force });
}

/**
 * Which result to create: an explicit `person_key` wins, else the top-ranked one, with every other
 * result returned so the caller sees what was NOT chosen. Pure.
 */
export function selectPerson(people: CachedWebPerson[], personKey?: string): { person: CachedWebPerson; alternatives: CachedWebPerson[] } | null {
  if (people.length === 0) return null;
  const person = personKey ? people.find((p) => p.person_key === personKey) : people[0];
  if (!person) return null;
  return { person, alternatives: people.filter((p) => p.person_key !== person.person_key) };
}

export interface MintByName {
  search: WebPeopleSearchResult;
  person: CachedWebPerson;
  alternatives: CachedWebPerson[];
  create: CreateFromWebData;
}

/**
 * One call: search the web for a name and mint the chosen person's page (the product API, Spin's
 * research). A trusted server caller: no per-caller allowance (`callerHash` null; the global cap
 * still bounds spend), tier `external`. `no_web_results` / `unknown_person_key` when nobody fits.
 */
export async function mintPersonByName(
  db: Db,
  { name, personKey, force, provider, surface }: { name: string; personKey?: string; force?: boolean; provider?: WebSearchProvider; surface: WebSearchSurface },
): Promise<MintByName> {
  const search = await searchWebPeople(db, { query: name, provider, surface, callerHash: null, callerTier: "external" });
  const picked = selectPerson(search.people, personKey);
  if (!picked) throw new AppError(personKey ? "unknown_person_key" : "no_web_results");
  const create = await createPersonFromWeb(db, { person: picked.person, provenance: { query: search.query, provider: search.provider }, force });
  return { search, ...picked, create };
}

/** The person a vote on a web pick stands on, or the dLogos profiles it may already be. */
export type PickedPerson =
  | {
      kind: "person";
      person: { id: string; slug: string; xHandle: string | null; firstName: string | null; lastName: string | null };
      created: boolean;
      /** The `profiles` row a web pick was minted into or found as (absent for a picked speaker). */
      row?: PersonRow;
    }
  | { kind: "existing"; existing: { slug: string; name: string }[] };

/** The pick's refusals in the vote's words: a search that is gone, or web search switched off. */
const VOTE_CODES: Partial<Record<string, "web_pick_expired" | "unavailable">> = {
  web_search_not_found: "web_pick_expired",
  web_search_expired: "web_pick_expired",
  web_people_search_disabled: "unavailable",
};

/**
 * A web pick as the profile a vote stands on (the vote actions' input step), a variant of
 * `mintPersonFromPick`: a name match on an existing profile creates nothing and comes back as
 * `existing` (the fan picks the profile). A search that is gone is `web_pick_expired`; search
 * switched off is `unavailable`; a pick that yields no profile is `nominee_unresolvable`. Indexing a
 * created person for search is the caller's effect (`row`).
 */
export async function pickPersonForVote(db: Db, pick: { searchId: string; personKey: string }): Promise<PickedPerson> {
  let data: CreateFromWebData;
  try {
    data = await mintPersonFromPick(db, pick);
  } catch (error) {
    const code = isAppError(error) ? VOTE_CODES[error.code] : undefined;
    if (code) throw new AppError(code, { details: { reason: isAppError(error) ? error.code : undefined } });
    throw error;
  }
  const candidates = data.existing_candidates ?? [];
  if (candidates.length) {
    return {
      kind: "existing",
      existing: candidates.flatMap((c) => (c.slug ? [{ slug: c.slug, name: [c.first_name, c.last_name].filter(Boolean).join(" ") || "This person" }] : [])),
    };
  }
  const p = data.profile;
  if (!p?.slug) throw new AppError("nominee_unresolvable", { details: { reason: "no_profile" } });
  return {
    kind: "person",
    person: { id: p.id, slug: p.slug, xHandle: p.x_handle ?? null, firstName: p.first_name ?? null, lastName: p.last_name ?? null },
    created: data.created,
    row: p,
  };
}
