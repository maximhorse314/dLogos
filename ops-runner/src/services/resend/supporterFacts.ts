// DEPRECATED (architecture v2, 2026-10-12): the Resend supporter-event sync is retired; the app fires no Resend events (the newsletter signup's direct contact write is separate). Do not use from app/. See docs/features/api/route-ledger.md.
import { and, count, eq, isNotNull, ne, or, sql, type SQL } from "drizzle-orm";
import { unionAll, type AnyPgColumn } from "drizzle-orm/pg-core";
import type { Db } from "@/db/client";
import { nominationBoosts as nb, nominationShares as shares, nominationSignatures as ns, podcastPledges, podcasts, profiles, topics } from "@/db/schema";

/**
 * Everything a supporter's Resend contact states, read on Drizzle: the step-for-step port of the
 * `build_supporter_resend_contact_properties` SQL function (which stays in the database, no longer
 * called), plus the affirmed-pledge count. A supporter is their profile (by id, else by address) and
 * every row their profile or their address wrote. `supporterFacts.pglite.ts` runs both on the same
 * rows and compares.
 *
 * @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers.
 */
export interface SupporterFacts {
  first_name: string | null;
  last_name: string | null;
  display_name: string | null;
  user_id: string | null;
  total_votes: number;
  total_boosts: number;
  total_comments: number;
  total_shares: number;
  total_questions: number;
  total_topics_suggested: number;
  first_campaign_supported: string | null;
  last_campaign_supported: string | null;
  last_guest_supported: string | null;
  last_podcast_supported: string | null;
  last_activity_at: string | null;
  /** Pledges whose backer affirmed consent: "has made a pledge", whatever happened after. */
  total_pledges: number;
}

/** Someone dLogos knows nothing about (a pure newsletter subscriber): every count zero. */
export const NO_SUPPORTER_FACTS: SupporterFacts = {
  first_name: null,
  last_name: null,
  display_name: null,
  user_id: null,
  total_votes: 0,
  total_boosts: 0,
  total_comments: 0,
  total_shares: 0,
  total_questions: 0,
  total_topics_suggested: 0,
  first_campaign_supported: null,
  last_campaign_supported: null,
  last_guest_supported: null,
  last_podcast_supported: null,
  last_activity_at: null,
  total_pledges: 0,
};

const guestName = sql<string | null>`coalesce(nullif(trim(concat_ws(' ', ${profiles.firstName}, ${profiles.lastName})), ''), ${profiles.xHandle}, ${profiles.slug})`;
const sameAddress = (column: AnyPgColumn, email: string | null) => (email ? sql`lower(${column}) = lower(${email})` : null);
const either = (...parts: (SQL | null)[]): SQL => or(...parts.filter((c): c is SQL => c !== null))!;
const tally = (query: PromiseLike<{ n: number }[]>) => Promise.resolve(query).then(([r]) => Number(r?.n ?? 0));

/** @deprecated The Resend supporter-event sync is retired (architecture v2); do not add callers. */
export async function readSupporterFacts(db: Db, input: { email: string | null; profileId: string | null }): Promise<SupporterFacts> {
  const email = input.email || null;
  const profileId = input.profileId || null;
  if (!email && !profileId) return NO_SUPPORTER_FACTS;

  // The person: the profile id when given (it wins), else the profile holding the address.
  const [person] = await db
    .select({ id: profiles.id, firstName: profiles.firstName, lastName: profiles.lastName, username: profiles.username })
    .from(profiles)
    .where(either(profileId ? eq(profiles.id, profileId) : null, sameAddress(profiles.email, email)))
    .orderBy(profileId ? sql`(${profiles.id} = ${profileId}) desc` : sql`1`)
    .limit(1);
  const id = person?.id ?? null;

  const signed = either(id ? eq(ns.signerId, id) : null, sameAddress(ns.email, email));
  const boosted = and(eq(nb.status, "paid"), either(id ? eq(nb.profileId, id) : null, sameAddress(nb.email, email)))!;
  const shared = either(id ? eq(shares.sharerId, id) : null, sameAddress(shares.sharerEmail, email));

  // Every supporting act (a vote, a paid boost, a share) with its time, guest and show.
  const act = (at: SQL) => ({ at: sql<string | null>`${at}`.as("act_at"), guest: guestName.as("act_guest"), podcast: sql<string | null>`${podcasts.name}`.as("act_podcast") });
  const acts = () =>
    unionAll(
      db.select(act(sql`${ns.createdAt}`)).from(ns).innerJoin(profiles, eq(profiles.id, ns.nomineeProfileId)).innerJoin(podcasts, eq(podcasts.id, ns.podcastId)).where(signed),
      db.select(act(sql`${nb.paidAt}`)).from(nb).innerJoin(profiles, eq(profiles.id, nb.nomineeProfileId)).innerJoin(podcasts, eq(podcasts.id, nb.podcastId)).where(boosted),
      db.select(act(sql`${shares.createdAt}`)).from(shares).innerJoin(profiles, eq(profiles.id, shares.nomineeProfileId)).innerJoin(podcasts, eq(podcasts.id, shares.podcastId)).where(shared),
    );
  const actAt = sql.raw(`"act_at"`);

  const [votes, paidBoosts, comments, shareCount, questions, statements, [first], [last], pledges] = await Promise.all([
    tally(db.select({ n: count() }).from(ns).where(signed)),
    tally(db.select({ n: count() }).from(nb).where(boosted)),
    tally(db.select({ n: count() }).from(ns).where(and(signed, ne(sql`coalesce(trim(${ns.comment}), '')`, "")))),
    // Share ACTIONS (one row per campaign and platform), not distinct campaigns shared.
    tally(db.select({ n: count() }).from(shares).where(shared)),
    id ? tally(db.select({ n: count() }).from(topics).where(and(eq(topics.creatorId, id), eq(topics.type, "question")))) : 0,
    id ? tally(db.select({ n: count() }).from(topics).where(and(eq(topics.creatorId, id), eq(topics.type, "statement")))) : 0,
    acts().orderBy(sql`${actAt} asc nulls last`).limit(1),
    acts().orderBy(sql`${actAt} desc nulls last`).limit(1),
    // Pledges are keyed by profile: an address-only contact has none.
    profileId ? tally(db.select({ n: count() }).from(podcastPledges).where(and(eq(podcastPledges.backerId, profileId), isNotNull(podcastPledges.consentConfirmedAt)))) : 0,
  ]);

  const campaign = (a: { guest: string | null; podcast: string | null } | undefined) => (a ? [a.guest, a.podcast].filter((v) => v !== null).join(" on ") : null);
  const composed = person ? [person.firstName, person.lastName].filter(Boolean).join(" ").trim() : "";
  return {
    first_name: person?.firstName ?? null,
    last_name: person?.lastName ?? null,
    display_name: person ? composed || person.username || null : null,
    user_id: id,
    total_votes: votes,
    total_boosts: paidBoosts,
    total_comments: comments,
    total_shares: shareCount,
    total_questions: questions,
    total_topics_suggested: statements,
    first_campaign_supported: campaign(first),
    last_campaign_supported: campaign(last),
    last_guest_supported: last?.guest ?? null,
    last_podcast_supported: last?.podcast ?? null,
    last_activity_at: last?.at ? new Date(last.at).toISOString() : null,
    total_pledges: pledges,
  };
}
