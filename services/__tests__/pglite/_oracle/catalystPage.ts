// FROZEN ORACLE (2026-10-21): the catalyst page's reads before the one-statement builders (4 waves: the
// person, their rows, the shows and nominees, then 8 statements per nomination), kept only so the parity test
// (catalystPage.pglite.ts) proves the builders return the same bytes. Never import it from app code.
import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationCatalysts, nominationSignatures, podcasts, profiles, topics } from "@/db/schema";
import { parseCatalystIdentifier, type CatalystNominationRef } from "@/lib/catalysts/paths";
import { getFOMOMilestone } from "@/lib/nomination/fomoMilestone";
import { personName } from "@/services/profiles/identity";
import { countSignatures, inPair, iso } from "@/services/catalysts/db";
import { PERSON_COLUMNS, personOf, type PersonRow } from "@/services/catalysts/profiles";
import type { CatalystMark, CatalystNomination, CatalystPerson, CatalystVoterFace } from "@/services/catalysts/types";

/** The page's data as the old read returned it (the type left the service with it). */
export interface CatalystPageData {
  person: CatalystPerson;
  nominations: CatalystNomination[];
  claimed: boolean;
}

/**
 * EVERYTHING THE CATALYST PAGE STATES, read on the server.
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
 * are pictured. Returns null when nothing qualifies, so the page answers 404.
 */

const MAX_NOMINATIONS = 6;
/** One person's catalyst rows across every nomination; filtered here, not in the query. */
const MAX_ROWS = 100;
const VOTER_FACES = 5;
const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

const nc = nominationCatalysts;
const ROW_COLUMNS = {
  id: nc.id,
  podcastId: nc.podcastId,
  nomineeProfileId: nc.nomineeProfileId,
  invitedAt: nc.invitedAt,
  claimedAt: nc.claimedAt,
  claimSource: nc.claimSource,
  supported: nc.supported,
  refCode: nc.refCode,
  supportProofUrl: nc.supportProofUrl,
  supportQuote: nc.supportQuote,
  supportPostedAt: nc.supportPostedAt,
  createdAt: nc.createdAt,
};
const PODCAST_COLUMNS = { id: podcasts.id, name: podcasts.name, slug: podcasts.slug, imageUrl: podcasts.imageUrl };
const NOMINEE_COLUMNS = {
  id: profiles.id,
  firstName: profiles.firstName,
  lastName: profiles.lastName,
  slug: profiles.slug,
  xHandle: profiles.xHandle,
  imageUrl: profiles.imageUrl,
};

interface CatalystRow {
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
  createdAt: string | null;
}
type PodcastRow = { id: string; name: string; slug: string; imageUrl: string | null };
type NomineeRow = { id: string; firstName: string | null; lastName: string | null; slug: string | null; xHandle: string | null; imageUrl: string | null };

const markOf = (p: PodcastRow): CatalystMark => ({ id: p.id, name: p.name, slug: p.slug, imageUrl: p.imageUrl });
const nomineeOf = (n: NomineeRow): CatalystNomination["nominee"] => ({ id: n.id, name: personName(n.firstName, n.lastName) || n.xHandle || "", slug: n.slug, handle: n.xHandle, imageUrl: n.imageUrl });

/** The person a `/c/<identifier>` names: by X handle, or by profile slug for someone with none. */
export async function findCatalystPerson(db: Db, identifier: string): Promise<PersonRow | null> {
  const parsed = parseCatalystIdentifier(identifier);
  if (!parsed) return null;
  const [row] = await db
    .select(PERSON_COLUMNS)
    .from(profiles)
    .where(parsed.kind === "handle" ? eq(profiles.xHandle, parsed.handle) : eq(profiles.slug, parsed.slug))
    .limit(1);
  return row ?? null;
}

export async function loadCatalystPage(
  db: Db,
  identifier: string,
  {
    invite = false,
    focus = null,
    now = () => new Date(),
  }: {
    invite?: boolean;
    /** The nomination the link is about (`?nom=`): led with when they have it. */
    focus?: CatalystNominationRef | null;
    now?: () => Date;
  } = {},
): Promise<CatalystPageData | null> {
  const profile = await findCatalystPerson(db, identifier);
  if (!profile) return null;
  const person = personOf(profile);

  const rowData: CatalystRow[] = await db
    .select(ROW_COLUMNS)
    .from(nc)
    .where(eq(nc.catalystProfileId, person.profileId))
    .orderBy(desc(nc.createdAt))
    .limit(MAX_ROWS);
  // A researched-only row gives no page; see the header for the rest.
  const rows = rowData.filter((r) => isOnPage(r, invite)).slice(0, MAX_NOMINATIONS);
  if (rows.length === 0) return null;

  const [podcastRows, nomineeRows] = await Promise.all([
    db.select(PODCAST_COLUMNS).from(podcasts).where(inArray(podcasts.id, unique(rows.map((r) => r.podcastId)))),
    db.select(NOMINEE_COLUMNS).from(profiles).where(inArray(profiles.id, unique(rows.map((r) => r.nomineeProfileId)))),
  ]);
  const podcastById = new Map(podcastRows.map((p) => [p.id, p]));
  const nomineeById = new Map(nomineeRows.map((n) => [n.id, n]));

  const weekAgo = new Date(now().getTime() - WEEK_MS).toISOString();
  const built = await Promise.all(
    rows.map((row) => {
      const podcast = podcastById.get(row.podcastId);
      const nominee = nomineeById.get(row.nomineeProfileId);
      return podcast && nominee?.slug ? catalystNomination(db, row, person.profileId, podcast, nominee, weekAgo) : null;
    }),
  );

  const nominations = built
    .filter((n): n is CatalystNomination => n !== null)
    .sort((a, b) => Number(b.champion) - Number(a.champion) || (b.invitedAt ?? "").localeCompare(a.invitedAt ?? ""));
  if (nominations.length === 0) return null;
  const at = focus ? nominations.findIndex((n) => isNomination(n, focus)) : -1;
  if (at > 0) nominations.unshift(...nominations.splice(at, 1));

  return { person, nominations, claimed: nominations.some((n) => !!n.claimedAt) };
}

/** One catalyst on one nomination, with everything their card states. */
export interface CatalystCardFacts {
  person: CatalystPerson;
  nomination: CatalystNomination;
}

/**
 * One catalyst on one nomination, by the slugs their share card is addressed by (the show, the
 * guest, the catalyst's profile slug): what their catalyst card states (`services/shareCards`).
 * Null unless they are invited to it or champion it (what the invite link shows).
 */
export async function loadCatalystCard(
  db: Db,
  ref: { podcastSlug: string; guestSlug: string; catalystSlug: string },
  { now = () => new Date() }: { now?: () => Date } = {},
): Promise<CatalystCardFacts | null> {
  const [[profile], [podcast], [nominee]] = await Promise.all([
    db.select(PERSON_COLUMNS).from(profiles).where(eq(profiles.slug, ref.catalystSlug)).limit(1),
    db.select(PODCAST_COLUMNS).from(podcasts).where(eq(podcasts.slug, ref.podcastSlug)).limit(1),
    db.select(NOMINEE_COLUMNS).from(profiles).where(eq(profiles.slug, ref.guestSlug)).limit(1),
  ]);
  if (!profile || !podcast || !nominee?.slug) return null;
  const [row]: CatalystRow[] = await db
    .select(ROW_COLUMNS)
    .from(nc)
    .where(and(eq(nc.podcastId, podcast.id), eq(nc.nomineeProfileId, nominee.id), eq(nc.catalystProfileId, profile.id)))
    .limit(1);
  if (!row || !isOnPage(row, true)) return null;
  const weekAgo = new Date(now().getTime() - WEEK_MS).toISOString();
  return { person: personOf(profile), nomination: await catalystNomination(db, row, profile.id, podcast, nominee, weekAgo) };
}

async function catalystNomination(
  db: Db,
  row: CatalystRow,
  catalystProfileId: string,
  podcast: PodcastRow,
  nominee: NomineeRow,
  weekAgo: string,
): Promise<CatalystNomination> {
  const facts = await nominationFacts(db, row, catalystProfileId, weekAgo);
  return {
    catalystId: row.id,
    podcast: markOf(podcast),
    nominee: nomineeOf(nominee),
    nominationPath: `/podcasts/${podcast.slug}/guests/${nominee.slug}`,
    post: hasPost(row) ? { url: row.supportProofUrl!, text: row.supportQuote!, postedAt: iso(row.supportPostedAt) } : null,
    invitedAt: iso(row.invitedAt),
    claimedAt: iso(row.claimedAt),
    claimSource: row.claimSource === "x" || row.claimSource === "admin" ? row.claimSource : null,
    champion: !!row.supported,
    refCode: row.refCode,
    ...facts,
    goal: getFOMOMilestone(facts.voteCount),
  };
}

/** Each count on its own, best effort: a failed count is logged and states zero, never fails the page. */
const counted = (label: string, read: Promise<number>) =>
  read.catch((error: unknown) => {
    console.error(`[catalysts] page: ${label} count failed`, error);
    return 0;
  });

async function nominationFacts(db: Db, row: CatalystRow, catalystProfileId: string, weekAgo: string) {
  const pair = inPair(row.podcastId, row.nomineeProfileId);
  // "N people have voted since" counts from the post's own date, never the nomination's start.
  const askedAt = hasPost(row) ? row.supportPostedAt : null;
  const ref = row.refCode;
  const ns = nominationSignatures;
  // Brought = votes carrying the rally code, less the catalyst's own (two counts, so an
  // anonymous vote, whose signer_id is null, still counts).
  const [votes, week, withCode, ownWithCode, sinceAsked, fanTopics, recent, peers] = await Promise.all([
    counted("votes", countSignatures(db, pair)),
    counted("week", countSignatures(db, and(pair, gte(ns.createdAt, weekAgo)))),
    ref ? counted("brought", countSignatures(db, and(pair, eq(ns.referrerCode, ref)))) : 0,
    ref ? counted("own", countSignatures(db, and(pair, eq(ns.referrerCode, ref), eq(ns.signerId, catalystProfileId)))) : 0,
    askedAt ? counted("since", countSignatures(db, and(pair, gte(ns.createdAt, askedAt)))) : 0,
    counted(
      "topics",
      db
        .select({ n: sql<number>`count(*)::int` })
        .from(topics)
        .where(and(eq(topics.podcastId, row.podcastId), eq(topics.speakerProfileId, row.nomineeProfileId), eq(topics.source, "user")))
        .then(([r]) => Number(r?.n ?? 0)),
    ),
    db
      .select({ firstName: ns.firstName, displayName: ns.displayName, imageUrl: profiles.imageUrl })
      .from(ns)
      .leftJoin(profiles, eq(profiles.id, ns.signerId))
      .where(and(pair, eq(ns.isPublic, true)))
      .orderBy(desc(ns.createdAt))
      .limit(12)
      .catch((error: unknown) => {
        console.error("[catalysts] page: recent voters read failed", error);
        return [];
      }),
    // Everyone on this nomination's catalyst list, for the number on the card.
    db
      .select({ id: nc.id, createdAt: nc.createdAt, supported: nc.supported, invitedAt: nc.invitedAt })
      .from(nc)
      .where(and(eq(nc.podcastId, row.podcastId), eq(nc.nomineeProfileId, row.nomineeProfileId)))
      .limit(500)
      .catch((error: unknown) => {
        console.error("[catalysts] page: catalyst list read failed", error);
        return [];
      }),
  ]);

  const recentVoters: CatalystVoterFace[] = [];
  for (const v of recent) {
    if (!v.imageUrl) continue;
    recentVoters.push({ name: v.displayName?.trim() || v.firstName?.trim() || "", imageUrl: v.imageUrl });
    if (recentVoters.length >= VOTER_FACES) break;
  }

  return {
    catalystNumber: catalystNumberOf(row, peers),
    voteCount: votes,
    votesThisWeek: week,
    votesSinceAsked: askedAt ? sinceAsked : null,
    broughtCount: Math.max(0, withCode - ownWithCode),
    fanTopicCount: fanTopics,
    recentVoters,
  };
}

const unique = (ids: string[]) => Array.from(new Set(ids));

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
    db.select(PODCAST_COLUMNS).from(podcasts).where(eq(podcasts.slug, ref.podcastSlug)).limit(1),
    db.select(NOMINEE_COLUMNS).from(profiles).where(eq(profiles.slug, ref.guestSlug)).limit(1),
  ]);
  if (!podcast || !nominee) return null;
  return { podcast: markOf(podcast), nominee: nomineeOf(nominee) };
}

interface PeerRow {
  id: string;
  createdAt: string | null;
  supported: boolean | null;
  invitedAt: string | null;
}

/**
 * The number on the card: their place on this nomination's catalyst list (invited or
 * championing), in the order we added them. Ties keep id order, so it never shuffles.
 */
export function catalystNumberOf(row: Pick<CatalystRow, "id" | "createdAt">, peers: PeerRow[]): number {
  const key = (p: { createdAt: string | null; id: string }) => `${p.createdAt ?? ""}|${p.id}`;
  const mine = key(row);
  const ahead = peers.filter((p) => p.id !== row.id && (p.supported || p.invitedAt) && key(p) < mine).length;
  return ahead + 1;
}

/** Their own post is on the row: what the page quotes, and what makes it public before a claim. */
const hasPost = (r: Pick<CatalystRow, "supportProofUrl" | "supportQuote">) => !!(r.supportProofUrl && r.supportQuote);

/** On their page: championed, or invited with their post on it (or any invite, on the invite link). */
const isOnPage = (r: Pick<CatalystRow, "supported" | "invitedAt" | "supportProofUrl" | "supportQuote">, invite: boolean) =>
  !!r.supported || (!!r.invitedAt && (invite || hasPost(r)));
