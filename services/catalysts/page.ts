import { eq, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationCatalysts, nominationSignatures, podcasts, profiles, topics } from "@/db/schema";
import { runBundle } from "@/db/bundle";
import { parseCatalystIdentifier, type CatalystNominationRef, type ParsedCatalystIdentifier } from "@/lib/catalysts/paths";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import { personName } from "@/services/profiles/identity";
import { nominationFactsColumns, toNominationPage, type NominationFactsRaw } from "@/services/shareCards/resolve";
import { pledgeOfferPairColumn, pledgeOfferSharedColumn, toPledgeOfferInput } from "@/services/pledges/beneficiaryReads";
import { iso } from "./db";
import { personOf, type PersonRow } from "./profiles";
import type { CatalystMark, CatalystNomination, CatalystOtherNomination, CatalystPageHead, CatalystPerson, CatalystVoterFace } from "./types";

/**
 * EVERYTHING THE CATALYST PAGE STATES, read on the server, in one statement per region
 * (docs/playbooks/services.md §4, "The data path"; docs/routes/catalyst-claim.md, "The bundle map").
 *
 * Which nominations a person's page shows:
 *   - every one they champion (`supported`: claimed, or marked by ops as backing it);
 *   - an invite with their own post on it (the post is public, so the page may quote it);
 *   - on the invite link itself (`invite`), every invite, post or not.
 * A post-less invite they have not claimed is shown to no one but them: they have said
 * nothing about it in public, so a page crediting them would put words in their mouth.
 *
 * Every number is counted here from the live rows: total votes, votes in the last 7
 * days, votes since their post, fan-written questions and topics, and the votes cast
 * through this person's links (`referrer_code = ref_code`), never counting their own.
 * Counts count every signature, public and private (the counting rule); only public voters
 * are pictured.
 *
 * Keyed by the route's identifier: each statement finds the person and their rows inside itself
 * (`pageRowsSql`), so the page's reads start together (one wave). The head (`getCatalystPageHead`:
 * the person, the lead nomination with everything its card states, the og chain's facts) and the
 * "Also from" list (`listCatalystPageOthers`) are separate statements, so the hero never waits for
 * the list's counts. The share card's runner (`loadCatalystCard`) uses the same row and facts builders.
 */

const MAX_NOMINATIONS = 6;
/** One person's catalyst rows across every nomination: the newest are taken, then filtered. */
const MAX_ROWS = 100;
const VOTER_FACES = 5;
/** Recent public voters read for the face row; those without a photo are skipped. */
const RECENT_VOTERS = 12;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const nc = nominationCatalysts;
const ns = nominationSignatures;

/** One page row as the statements build it (`rowJson`): the catalyst row, its show and its nominee. */
interface RawRow {
  id: string;
  podcastId: string;
  nomineeProfileId: string;
  invitedAt: string | null;
  claimedAt: string | null;
  claimSource: string | null;
  supported: boolean | null;
  refCode: string | null;
  supportProofUrl: string | null;
  supportQuote: string | null;
  supportPostedAt: string | null;
  podcast: { id: string; name: string; slug: string; imageUrl: string | null };
  nominee: { id: string; firstName: string | null; lastName: string | null; slug: string | null; xHandle: string | null; imageUrl: string | null };
}

/** The counts, faces and place on the list (`factsJson`). */
interface RawFacts {
  votes: number;
  week: number;
  withCode: number;
  ownWithCode: number;
  sinceAsked: number;
  topics: number;
  recent: Array<{ firstName: string | null; displayName: string | null; imageUrl: string | null }>;
  ahead: number;
}

const markOf = (p: RawRow["podcast"]): CatalystMark => ({ id: p.id, name: p.name, slug: p.slug, imageUrl: p.imageUrl });
const nomineeOf = (n: RawRow["nominee"]): CatalystNomination["nominee"] => ({
  id: n.id,
  name: personName(n.firstName, n.lastName) || n.xHandle || "",
  slug: n.slug,
  handle: n.xHandle,
  imageUrl: n.imageUrl,
});

/** A non-empty text (JavaScript's truthiness, as the page reads it). */
const filled = (value: SQL) => sql`coalesce(${value}, '') <> ''`;
/** Their own post is on the row: what the page quotes, and what makes it public before a claim. */
const hasPostSql = (r: SQL) => sql`(${filled(sql`${r}.support_proof_url`)} and ${filled(sql`${r}.support_quote`)})`;
/** On their page: championed, or invited with their post on it (or any invite, on the invite link). */
const onPageSql = (r: SQL, invite: boolean) => sql`(${r}.supported or (${r}.invited_at is not null and ${invite ? sql`true` : hasPostSql(r)}))`;

/** The person a `/c/<identifier>` names: by X handle, or by profile slug for someone with none. */
const personWhere = (parsed: ParsedCatalystIdentifier) => (parsed.kind === "handle" ? eq(profiles.xHandle, parsed.handle) : eq(profiles.slug, parsed.slug));

/** The catalyst row's columns the statements read, from `nomination_catalysts` under alias `r`. */
const ROW_SELECT = sql.raw(
  "r.id, r.podcast_id, r.nominee_profile_id, r.catalyst_profile_id, r.invited_at, r.claimed_at, r.claim_source, r.supported, " +
    "r.ref_code, r.support_proof_url, r.support_quote, r.support_posted_at, r.created_at",
);
/** The row's show (`pc`) and nominee (`n`), as `rowJson` reads them. */
const MARK_SELECT = sql.raw(
  "pc.name as podcast_name, pc.slug as podcast_slug, pc.image_url as podcast_image_url, " +
    "n.first_name as nominee_first_name, n.last_name as nominee_last_name, n.slug as nominee_slug, " +
    "n.x_handle as nominee_x_handle, n.image_url as nominee_image_url",
);

/**
 * The page's rows for a person, as CTEs ending in `cp_page` (each row with its show and nominee and its
 * `rank`: 1 is the lead). The rule, once: their newest `MAX_ROWS` rows, those on the page, the first
 * `MAX_NOMINATIONS`, those whose nominee has a slug; led by the nomination the link names, then
 * champions, then the newest invite (to the millisecond, as the page compares them), then the newest row.
 */
function pageRowsSql(parsed: ParsedCatalystIdentifier, invite: boolean, focus: CatalystNominationRef | null): SQL {
  const r = sql.raw("r");
  const focusFirst = focus ? sql`(pc.slug = ${focus.podcastSlug} and n.slug = ${focus.guestSlug}) desc, ` : sql``;
  return sql`cp_person as (
      select ${profiles.id} as id from ${profiles} where ${personWhere(parsed)} limit 1
    ),
    cp_recent as (
      select ${ROW_SELECT} from ${nc} r
      where r.catalyst_profile_id = (select id from cp_person)
      order by r.created_at desc limit ${MAX_ROWS}
    ),
    cp_shown as (
      select * from cp_recent r where ${onPageSql(r, invite)} order by r.created_at desc limit ${MAX_NOMINATIONS}
    ),
    cp_page as (
      select r.*, ${MARK_SELECT},
        row_number() over (order by ${focusFirst}r.supported desc,
          date_trunc('milliseconds', r.invited_at) desc nulls last, r.created_at desc) as rank
      from cp_shown r
      join ${podcasts} pc on pc.id = r.podcast_id
      join ${profiles} n on n.id = r.nominee_profile_id
      where ${filled(sql`n.slug`)}
    )`;
}

/** A row (catalyst columns + `MARK_SELECT`, alias `r`) as JSON: the catalyst row, its show and its nominee. */
function rowJson(r: SQL): SQL {
  return sql`jsonb_build_object(
    'id', ${r}.id, 'podcastId', ${r}.podcast_id, 'nomineeProfileId', ${r}.nominee_profile_id,
    'invitedAt', ${r}.invited_at::text, 'claimedAt', ${r}.claimed_at::text, 'claimSource', ${r}.claim_source,
    'supported', ${r}.supported, 'refCode', ${r}.ref_code, 'supportProofUrl', ${r}.support_proof_url,
    'supportQuote', ${r}.support_quote, 'supportPostedAt', ${r}.support_posted_at::text,
    'podcast', json_build_object('id', ${r}.podcast_id, 'name', ${r}.podcast_name, 'slug', ${r}.podcast_slug, 'imageUrl', ${r}.podcast_image_url),
    'nominee', json_build_object('id', ${r}.nominee_profile_id, 'firstName', ${r}.nominee_first_name, 'lastName', ${r}.nominee_last_name,
      'slug', ${r}.nominee_slug, 'xHandle', ${r}.nominee_x_handle, 'imageUrl', ${r}.nominee_image_url)
  )`;
}

/** The pair's signatures (alias `s`), public and private (the counting rule). */
const inPairOf = (r: SQL) => sql`s.podcast_id = ${r}.podcast_id and s.nominee_profile_id = ${r}.nominee_profile_id`;
const countWhere = (where: SQL) => sql`(select count(*)::int from ${ns} s where ${where})`;

/**
 * Everything one catalyst row's card states, as JSON correlated to the row `r` (catalyst row columns):
 * total votes, the week's, those through their rally code and their own among them (two counts, so an
 * anonymous vote, whose signer_id is null, still counts), votes since their post (from the post's own
 * date, never the nomination's start), fan-written topics (AI-seeded ones are not counted), the newest
 * public voters, and how many on this nomination's catalyst list (invited or championing) were added
 * before them, the card's "No." (ties by id, so it never shuffles; an undated row counts as the newest).
 */
function factsJson(r: SQL, weekAgo: string): SQL {
  const pair = inPairOf(r);
  const hasRef = filled(sql`${r}.ref_code`);
  const askedAt = sql`case when ${hasPostSql(r)} then ${r}.support_posted_at end`;
  return sql`jsonb_build_object(
    'votes', ${countWhere(pair)},
    'week', ${countWhere(sql`${pair} and s.created_at >= ${weekAgo}::timestamptz`)},
    'withCode', case when ${hasRef} then ${countWhere(sql`${pair} and s.referrer_code = ${r}.ref_code`)} else 0 end,
    'ownWithCode', case when ${hasRef} then ${countWhere(sql`${pair} and s.referrer_code = ${r}.ref_code and s.signer_id = ${r}.catalyst_profile_id`)} else 0 end,
    'sinceAsked', case when ${askedAt} is not null then ${countWhere(sql`${pair} and s.created_at >= ${askedAt}`)} else 0 end,
    'topics', (select count(*)::int from ${topics} t
      where t.podcast_id = ${r}.podcast_id and t.speaker_profile_id = ${r}.nominee_profile_id and t.source = 'user'),
    'recent', (select coalesce(json_agg(json_build_object('firstName', v.first_name, 'displayName', v.display_name, 'imageUrl', v.image_url)
        order by v.created_at desc), '[]'::json)
      from (select s.first_name, s.display_name, s.created_at, p.image_url from ${ns} s left join ${profiles} p on p.id = s.signer_id
        where ${pair} and s.is_public = true order by s.created_at desc limit ${RECENT_VOTERS}) v),
    'ahead', (select count(*)::int from ${nc} p
      where p.podcast_id = ${r}.podcast_id and p.nominee_profile_id = ${r}.nominee_profile_id and p.id <> ${r}.id
        and (p.supported or p.invited_at is not null)
        and (coalesce(p.created_at, 'infinity'::timestamptz), p.id) < (coalesce(${r}.created_at, 'infinity'::timestamptz), ${r}.id))
  )`;
}

/** A row with its facts, as one JSON value. */
const withFacts = (r: SQL, weekAgo: string) => sql`${rowJson(r)} || jsonb_build_object('facts', ${factsJson(r, weekAgo)})`;

const weekAgoOf = (now: () => Date) => new Date(now().getTime() - WEEK_MS).toISOString();

/** A row and its facts as the page states them. */
function toNomination(row: RawRow, facts: RawFacts): CatalystNomination {
  const post = !!(row.supportProofUrl && row.supportQuote);
  const askedAt = post ? row.supportPostedAt : null;
  const recentVoters: CatalystVoterFace[] = [];
  for (const v of facts.recent) {
    if (!v.imageUrl) continue;
    recentVoters.push({ name: v.displayName?.trim() || v.firstName?.trim() || "", imageUrl: v.imageUrl });
    if (recentVoters.length >= VOTER_FACES) break;
  }
  return {
    catalystId: row.id,
    podcast: markOf(row.podcast),
    nominee: nomineeOf(row.nominee),
    nominationPath: `/podcasts/${row.podcast.slug}/guests/${row.nominee.slug}`,
    post: post ? { url: row.supportProofUrl!, text: row.supportQuote!, postedAt: iso(row.supportPostedAt) } : null,
    invitedAt: iso(row.invitedAt),
    claimedAt: iso(row.claimedAt),
    claimSource: row.claimSource === "x" || row.claimSource === "admin" ? row.claimSource : null,
    champion: !!row.supported,
    refCode: row.refCode,
    catalystNumber: facts.ahead + 1,
    voteCount: facts.votes,
    votesThisWeek: facts.week,
    votesSinceAsked: askedAt ? facts.sinceAsked : null,
    broughtCount: Math.max(0, facts.withCode - facts.ownWithCode),
    fanTopicCount: facts.topics,
    recentVoters,
    goal: getFOMOMilestone(facts.votes),
  };
}

/** The person (`profiles` under alias `p`) as JSON, keyed as `PERSON_COLUMNS` (what `personOf` maps). */
const PERSON_JSON = sql.raw(
  "json_build_object('id', p.id, 'slug', p.slug, 'xHandle', p.x_handle, 'firstName', p.first_name, " +
    "'lastName', p.last_name, 'imageUrl', p.image_url, 'bio', p.bio, 'profileType', p.profile_type)",
);
const personOfCte = sql`(select ${PERSON_JSON} from ${profiles} p where p.id = (select id from cp_person))`;

export interface CatalystPageOptions {
  /** On the `?claim` link: every invite shows, post or not. */
  invite?: boolean;
  /** The nomination the link is about (`?nom=`): led with when they have it. */
  focus?: CatalystNominationRef | null;
  now?: () => Date;
}

type RawWithFacts = RawRow & { facts: RawFacts };

/**
 * The head of a person's catalyst page, in ONE statement keyed by the route's identifier: the person,
 * the lead nomination with everything its card states, whether any nomination is claimed (the page may
 * be indexed), how many more the page lists, and the og chain's facts for the lead (the share-card
 * page, `nominationFactsColumns`, by the lead's slugs inside the statement). Null when nothing
 * qualifies, so the page answers 404.
 */
export async function getCatalystPageHead(
  db: Db,
  identifier: string,
  { invite = false, focus = null, now = () => new Date() }: CatalystPageOptions = {},
): Promise<CatalystPageHead | null> {
  const parsed = parseCatalystIdentifier(identifier);
  if (!parsed) return null;
  const r = sql.raw("r");
  const leadSlug = (column: string) => sql`(select ${sql.raw(column)} from cp_page where rank = 1)`;
  const og = nominationFactsColumns(db, leadSlug("podcast_slug"), leadSlug("nominee_slug"));
  const ogJson = sql.join(
    Object.entries(og).map(([key, column]) => sql`${sql.raw(`'${key}'`)}, ${column.getSQL()}`),
    sql`, `,
  );
  // The lead's pledge offer rides in the head (its Vote names the flow's step with no read after this one).
  const leadId = (column: string) => sql`(select ${sql.raw(column)} from cp_page where rank = 1)`;
  const offer = pledgeOfferPairColumn(db, { podcastId: leadId("podcast_id"), nomineeProfileId: leadId("nominee_profile_id") });
  const statement = sql`(with ${pageRowsSql(parsed, invite, focus)}
    select json_build_object(
      'person', ${personOfCte},
      'lead', (select ${withFacts(r, weekAgoOf(now))} from cp_page r where r.rank = 1),
      'claimed', exists (select 1 from cp_page where claimed_at is not null),
      'others', (select count(*)::int from cp_page where rank > 1),
      'og', case when exists (select 1 from cp_page) then json_build_object(${ogJson}) end,
      'offer', case when exists (select 1 from cp_page) then ${offer} end,
      'offer_shared', ${pledgeOfferSharedColumn(db)}
    ))`;
  const { head } = (await runBundle(db, { head: statement.as("head") })) as unknown as {
    head: { person: PersonRow | null; lead: RawWithFacts | null; claimed: boolean; others: number; og: NominationFactsRaw | null; offer: unknown; offer_shared: unknown } | null;
  };
  if (!head?.person || !head.lead) return null;
  const { facts, ...row } = head.lead;
  return {
    person: personOf(head.person),
    lead: toNomination(row, facts),
    claimed: head.claimed,
    others: head.others,
    og: head.og ? toNominationPage(head.og) : null,
    voteOffer: toPledgeOfferInput(head.offer_shared, head.offer),
  };
}

/**
 * The page's other nominations ("Also from"), after the lead, in the page's order, each with its vote
 * count: ONE statement keyed by the identifier, by the same rows rule as the head (`pageRowsSql`).
 */
export async function listCatalystPageOthers(
  db: Db,
  identifier: string,
  { invite = false, focus = null }: Omit<CatalystPageOptions, "now"> = {},
): Promise<CatalystOtherNomination[]> {
  const parsed = parseCatalystIdentifier(identifier);
  if (!parsed) return [];
  const r = sql.raw("r");
  const statement = sql`(with ${pageRowsSql(parsed, invite, focus)}
    select coalesce(json_agg(${rowJson(r)} || jsonb_build_object('votes', ${countWhere(inPairOf(r))}) order by r.rank), '[]'::json)
    from cp_page r where r.rank > 1)`;
  const { others } = (await runBundle(db, { others: statement.as("others") })) as unknown as { others: Array<RawRow & { votes: number }> };
  return others.map((row) => ({
    catalystId: row.id,
    podcast: markOf(row.podcast),
    nominee: nomineeOf(row.nominee),
    nominationPath: `/podcasts/${row.podcast.slug}/guests/${row.nominee.slug}`,
    voteCount: row.votes,
  }));
}

/** One catalyst on one nomination, with everything their card states. */
export interface CatalystCardFacts {
  person: CatalystPerson;
  nomination: CatalystNomination;
}

/**
 * One catalyst on one nomination, by the slugs their share card is addressed by (the show, the
 * guest, the catalyst's profile slug): what their catalyst card states (`services/shareCards`), in ONE
 * statement with the page's row and facts builders. Null unless they are invited to it or champion it
 * (what the invite link shows).
 */
export async function loadCatalystCard(
  db: Db,
  ref: { podcastSlug: string; guestSlug: string; catalystSlug: string },
  { now = () => new Date() }: { now?: () => Date } = {},
): Promise<CatalystCardFacts | null> {
  const r = sql.raw("r");
  const statement = sql`(with
    cp_person as (select ${profiles.id} as id from ${profiles} where ${eq(profiles.slug, ref.catalystSlug)} limit 1),
    cp_card as (
      select ${ROW_SELECT}, ${MARK_SELECT}
      from (select * from ${podcasts} where ${eq(podcasts.slug, ref.podcastSlug)} limit 1) pc
      join (select * from ${profiles} where ${eq(profiles.slug, ref.guestSlug)} limit 1) n on ${filled(sql`n.slug`)}
      join ${nc} r on r.podcast_id = pc.id and r.nominee_profile_id = n.id and r.catalyst_profile_id = (select id from cp_person)
      limit 1
    )
    select json_build_object(
      'person', ${personOfCte},
      'card', (select ${withFacts(r, weekAgoOf(now))} from cp_card r where ${onPageSql(r, true)})
    ))`;
  const { card } = (await runBundle(db, { card: statement.as("card") })) as unknown as {
    card: { person: PersonRow | null; card: RawWithFacts | null } | null;
  };
  if (!card?.person || !card.card) return null;
  const { facts, ...row } = card.card;
  return { person: personOf(card.person), nomination: toNomination(row, facts) };
}

/** Is this the nomination a link names? */
export function isNomination(n: Pick<CatalystNomination, "podcast" | "nominee">, ref: CatalystNominationRef): boolean {
  return n.podcast.slug === ref.podcastSlug && n.nominee.slug === ref.guestSlug;
}

export interface NominationBySlugs {
  podcast: CatalystMark;
  nominee: CatalystMark & { handle: string | null };
}

/**
 * The nomination a `?nom=` names, for the card an admin makes from a swapped handle. Null when
 * either slug matches nothing; the invite then checks it has votes.
 */
export async function findNominationBySlugs(db: Db, ref: CatalystNominationRef): Promise<NominationBySlugs | null> {
  const [[podcast], [nominee]] = await Promise.all([
    db.select({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, imageUrl: podcasts.imageUrl }).from(podcasts).where(eq(podcasts.slug, ref.podcastSlug)).limit(1),
    db
      .select({ id: profiles.id, firstName: profiles.firstName, lastName: profiles.lastName, slug: profiles.slug, xHandle: profiles.xHandle, imageUrl: profiles.imageUrl })
      .from(profiles)
      .where(eq(profiles.slug, ref.guestSlug))
      .limit(1),
  ]);
  if (!podcast || !nominee) return null;
  return { podcast: markOf(podcast), nominee: nomineeOf(nominee) };
}
