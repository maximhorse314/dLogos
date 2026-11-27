// FROZEN ORACLE (2026-10-20, base 27a535fe0): the pre-refactor implementation, kept only so the parity test
// (nominationLiveParity.pglite.ts) proves the refactored reads return the same bytes. Never import it from app code.
import { and, count, eq, or, type SQL } from "drizzle-orm";
import { nominationSignatures as ns, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { OWN_COLUMNS, inPair, inPairs, pairKey, toOwn } from "./votesShared";
import type { OwnSignature, Pair, PublicInviter, SignatureHints, ViewerKey, ViewerVotes } from "@/services/votes/types";


/** The viewer's signatures: by their profile or the address they voted with (private ones included). */
function byViewer(viewer: ViewerKey): SQL | null {
  const keys = [viewer.profileId ? eq(ns.signerId, viewer.profileId) : null, viewer.email ? eq(ns.email, viewer.email.toLowerCase()) : null].filter(
    (c): c is SQL => c !== null,
  );
  return keys.length ? (or(...keys) ?? null) : null;
}

const MAX_PAIRS = 200;

/**
 * THE VIEWER'S VOTES ON A BATCH OF NOMINATIONS: which of `pairs` the viewer signed (private
 * signatures included; the caller passes a server-verified identity), and with `withCounts` every
 * pair's signature count (public and private, as every count on the site). Keyed by `pairKey`.
 * A viewer with no key has voted on none.
 */
export async function listViewerVotes(db: Db, input: { viewer: ViewerKey; pairs: readonly Pair[]; withCounts?: boolean }): Promise<ViewerVotes> {
  const pairs = dedupe(input.pairs).slice(0, MAX_PAIRS);
  if (!pairs.length) return { voted: [], ...(input.withCounts ? { counts: {} } : {}) };
  const signer = byViewer(input.viewer);
  const [mine, counts] = await Promise.all([
    signer
      ? db
          .selectDistinct({ podcastId: ns.podcastId, nomineeProfileId: ns.nomineeProfileId })
          .from(ns)
          .where(and(inPairs(pairs), signer))
      : Promise.resolve([] as Pair[]),
    input.withCounts
      ? db
          .select({ podcastId: ns.podcastId, nomineeProfileId: ns.nomineeProfileId, n: count() })
          .from(ns)
          .where(inPairs(pairs))
          .groupBy(ns.podcastId, ns.nomineeProfileId)
      : Promise.resolve(null),
  ]);
  const voted = mine.map(pairKey);
  if (!counts) return { voted };
  const byKey: Record<string, number> = Object.fromEntries(pairs.map((p) => [pairKey(p), 0]));
  for (const row of counts) byKey[pairKey(row)] = Number(row.n);
  return { voted, counts: byKey };
}

/**
 * The nominees the viewer has voted for on one show (the podcast board's Voted marks), private
 * signatures included: by their profile or the address they voted with.
 */
export async function listViewerNominees(db: Db, input: { viewer: ViewerKey; podcastId: string }): Promise<string[]> {
  const signer = byViewer(input.viewer);
  if (!signer) return [];
  const rows = await db
    .selectDistinct({ nomineeProfileId: ns.nomineeProfileId })
    .from(ns)
    .where(and(eq(ns.podcastId, input.podcastId), signer));
  return rows.map((r) => r.nomineeProfileId).filter((id): id is string => !!id);
}

/**
 * THE SHOWS ON WHICH THE VIEWER VOTED FOR THIS PERSON (the speaker profile's board, one read for
 * every row): distinct podcast ids of the viewer's signatures for `nomineeProfileId`, private ones
 * included (the caller passes a server-verified identity). A viewer with no key has voted on none.
 */
export async function listVotedPodcasts(db: Db, input: { viewer: ViewerKey; nomineeProfileId: string }): Promise<string[]> {
  const signer = byViewer(input.viewer);
  if (!signer) return [];
  const rows = await db
    .selectDistinct({ podcastId: ns.podcastId })
    .from(ns)
    .where(and(eq(ns.nomineeProfileId, input.nomineeProfileId), signer));
  return rows.map((r) => r.podcastId);
}

function dedupe(pairs: readonly Pair[]): Pair[] {
  const seen = new Map<string, Pair>();
  for (const p of pairs) seen.set(pairKey(p), { podcastId: p.podcastId, nomineeProfileId: p.nomineeProfileId });
  return Array.from(seen.values());
}

/**
 * The signature this browser remembers casting on the pair (a vote cast without a login cookie):
 * matched by any of the hints it kept (the signature id, its invite code, the address it voted with),
 * only within the pair. Only the visitor's own ordinal and invite code come back.
 */
export async function findSignatureByHints(db: Db, input: { pair: Pair; hints: SignatureHints }): Promise<OwnSignature | null> {
  const { signatureId, inviteCode, email } = input.hints;
  const keys = [
    signatureId && /^[0-9a-f-]{36}$/i.test(signatureId) ? eq(ns.id, signatureId) : null,
    inviteCode ? eq(ns.inviteCode, inviteCode) : null,
    email ? eq(ns.email, email.trim().toLowerCase()) : null,
  ].filter((c): c is SQL => c !== null);
  if (!keys.length) return null;
  const [row] = await db
    .select(OWN_COLUMNS)
    .from(ns)
    .where(and(inPair(input.pair), or(...keys)))
    .limit(1);
  return row ? toOwn(row) : null;
}

/**
 * Who shared the link a visitor arrived on (`?ref=<invite code>`): only a signer who made their
 * name public, so a private signer's code reads exactly like an unknown one. Only a display first
 * name and a photo leave.
 */
export async function findPublicInviter(db: Db, input: { pair: Pair; code: string }): Promise<PublicInviter | null> {
  const [row] = await db
    .select({ displayName: ns.displayName, firstName: ns.firstName, imageUrl: profiles.imageUrl })
    .from(ns)
    .leftJoin(profiles, eq(profiles.id, ns.signerId))
    .where(and(inPair(input.pair), eq(ns.inviteCode, input.code), eq(ns.isPublic, true)))
    .limit(1);
  if (!row) return null;
  const name = row.displayName?.trim() || row.firstName?.trim().split(/\s+/)[0] || null;
  return name ? { name, avatarUrl: row.imageUrl ?? null } : null;
}

/**
 * How many votes the person with this X handle cast before they signed in with X (the X sign-in's
 * "votes confirmed" analytics effect): their profile, its address and every signature it signed.
 * The handle is the right key here: the data comes from X. Null when no profile has the handle.
 */
export async function countVotesByHandle(db: Db, input: { xHandle: string }): Promise<{ profileId: string; email: string | null; voteCount: number } | null> {
  const handle = `@${input.xHandle.trim().replace(/^@+/, "").toLowerCase()}`;
  if (handle === "@") return null;
  const [person] = await db.select({ id: profiles.id, email: profiles.email }).from(profiles).where(eq(profiles.xHandle, handle)).limit(1);
  if (!person) return null;
  const [votes] = await db.select({ n: count() }).from(ns).where(eq(ns.signerId, person.id));
  return { profileId: person.id, email: person.email ?? null, voteCount: Number(votes?.n ?? 0) };
}

