import { or } from "drizzle-orm";
import { profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { TEASER_PEOPLE, type TeaserPerson } from "@/constants/nominateTeaser";
import { matchName, personName } from "@/services/profiles/identity";
import { nameIs } from "@/services/profiles/names";
import { listNominationsForSpeaker } from "./rankings";
import type { RankedNomination } from "./types";
import type { TeaserNomination } from "./teaserTypes";

/** A same-name person's real nominations, read to pick the one to show. */
const PER_PERSON = 50;

/**
 * The nomination to show for one person, or null. Only profiles whose full name IS this person
 * count; among those, the chosen show wins when a real nomination exists for it, otherwise their
 * most-voted one. A person with none is left out: the teaser's "Vote now" casts a vote. Pure.
 */
export function pickTeaserNomination(person: TeaserPerson, candidates: readonly RankedNomination[]): TeaserNomination | null {
  const wantShow = matchName(person.show);
  let best: { n: RankedNomination; preferred: boolean } | null = null;
  for (const n of candidates) {
    if (n.votes <= 0) continue;
    const preferred = matchName(n.podcast.name) === wantShow;
    if (!best || (preferred && !best.preferred) || (preferred === best.preferred && n.votes > best.n.votes)) best = { n, preferred };
  }
  if (!best) return null;
  const { n } = best;
  return {
    key: `${n.podcast.id}:${n.nominee.id}`,
    face: person.face,
    votes: n.votes,
    speaker: { profileId: n.nominee.id, slug: n.nominee.slug, handle: n.nominee.xHandle || null, name: n.nominee.name, imageUrl: n.nominee.imageUrl },
    show: { id: n.podcast.id, slug: n.podcast.slug, name: n.podcast.name, imageUrl: n.podcast.imageUrl },
  };
}

/**
 * The nominate pair stage's teaser: each hand-picked person (`constants/nominateTeaser`) resolved
 * against THIS database by name (ids differ between prod and staging), with the pair to show from
 * their real nominations (`listNominationsForSpeaker`). Anyone who does not resolve is skipped.
 * Every name is matched in one statement over `idx_profiles_name_lower` (`nameIs`); an `ILIKE` match
 * read the whole table, once per person (docs/playbooks/services.md §9).
 */
export async function listTeaserNominations(db: Db, people: readonly TeaserPerson[] = TEASER_PEOPLE): Promise<TeaserNomination[]> {
  const names = people.map((person) => {
    const [first, ...rest] = person.name.split(/\s+/);
    return nameIs(first, rest.join(" "));
  });
  const rows = names.length ? await db.select({ id: profiles.id, first: profiles.firstName, last: profiles.lastName }).from(profiles).where(or(...names)) : [];
  const resolved = await Promise.all(
    people.map(async (person) => {
      const matches = rows.filter((r) => matchName(personName(r.first, r.last)) === matchName(person.name)).slice(0, 3);
      const nominations = (await Promise.all(matches.map((m) => listNominationsForSpeaker(db, { nomineeProfileId: m.id, limit: PER_PERSON })))).flat();
      return pickTeaserNomination(person, nominations);
    }),
  );
  return resolved.filter((n): n is TeaserNomination => n !== null);
}
