// The resolver's doors to the app's services: people come from `services/profiles`, X accounts from
// `services/xProfiles`, a new person from X is `catalysts.findOrCreateCatalystProfile` (indexed for
// search as its effect). Every lookup by X handle here is X-sourced: the handle is the one the model
// named, checked against X before it becomes anyone's identity.
import type { Db } from "@/db/client";
import { callService } from "@/lib/services/callService";
import { findOrCreateCatalystProfile } from "@/services/catalysts";
import { findPublicFiguresByName, resolvePerson, type PersonRow } from "@/services/profiles";
import { storeXPhoto } from "@/services/profilePhotoService";
import { indexPerson } from "@/services/search";
import { getProfile, type XProfile } from "@/services/xProfiles";
import { log } from "../../log";
import type { CatalystResolverDeps } from "./types";

/** Who `findOrCreateCatalystProfile` makes a profile for: an X account by its canonical handle. */
type CatalystAuthor = Parameters<typeof findOrCreateCatalystProfile>[1];

/** The profile of an X account (canonical "@lower"), or null. */
export async function findProfileByHandle(handle: string): Promise<PersonRow | null> {
  const { data } = await callService(resolvePerson, handle);
  return data?.x_handle === handle ? data : null;
}

/** Index a person just made for search: best effort, never fails the caller. */
export function indexMadePerson(person: PersonRow): void {
  void indexPerson(person).catch((error: unknown) => log.warn("search index of a new person failed (non-fatal)", { error: String(error) }));
}

/** A person from an X account the resolver already checked: the account is not looked up again. */
async function createProfileFromX(handle: string, account: XProfile): Promise<PersonRow> {
  const make = (db: Db, author: CatalystAuthor) =>
    findOrCreateCatalystProfile(db, author, { getXProfile: async () => account, storePhoto: (url) => storeXPhoto(url) });
  await callService(make, { handle, name: account.name, avatarUrl: account.avatarUrl }, (r) => {
    if (r.ok && r.data.made) indexMadePerson(r.data.made);
    return {};
  });
  const person = await findProfileByHandle(handle);
  if (!person) throw new Error(`createProfileFromX: no profile for ${handle} after creating it`);
  return person;
}

export function createCatalystResolverDeps(): CatalystResolverDeps {
  return {
    findProfileByHandle,
    findProfilesByName: async (firstName, lastName) => (await callService(findPublicFiguresByName, { firstName, lastName })).data,
    // An outage (no Apify token, Apify down) throws `unavailable`, which the resolver records as
    // lookup_unavailable (retry in hours), never as a missing account.
    lookupX: (handle) => getProfile(handle),
    createProfileFromX,
  };
}
