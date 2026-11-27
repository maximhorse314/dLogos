import { createHash, randomBytes, randomUUID } from "crypto";
import { and, eq, isNull, notExists, or, sql } from "drizzle-orm";
import { AppError } from "@/lib/errors";
import { nominationSignatures as ns, nominationVideos, profiles } from "@/db/schema";
import { pledgeDisplayName } from "@/lib/nominate/pledgeLogic";
import { withAdvisoryLock, type Db } from "@/db/client";
import { OWN_COLUMNS, inPair, toOwn } from "./shared";
import type { AdminActor, CommentedSignature, Pair, RecordedVote, SignatureInput, Signer, VoteInput, VoteSource, ViewerKey } from "./types";

/** Six uppercase hex characters, the shape `generate_nomination_invite_code` produces. */
const newInviteCode = () => randomBytes(3).toString("hex").toUpperCase();

const isUniqueViolation = (error: unknown) => {
  const e = error as { code?: unknown; cause?: { code?: unknown } } | null;
  return e?.code === "23505" || e?.cause?.code === "23505";
};

/**
 * A repeat vote (the address already signed the pair), in one statement: its signature, linked to the
 * signer's profile when it had none. Null for a first vote.
 */
async function repeatVote(db: Db, pair: Pair, email: string, signerId: string | null): Promise<RecordedVote | null> {
  const mine = and(inPair(pair), eq(ns.email, email));
  const stored = db.select(OWN_COLUMNS).from(ns).where(mine).limit(1);
  if (!signerId) {
    const [row] = await stored;
    return row ? { ...toOwn(row), isNew: false } : null;
  }
  const linked = db.$with("linked").as(db.update(ns).set({ signerId }).where(and(mine, isNull(ns.signerId))).returning(OWN_COLUMNS));
  // The linked row, else the stored one (a union under the statement's top-level WITH).
  const answer = db.select().from(linked).unionAll(db.select(OWN_COLUMNS).from(ns).where(and(mine, notExists(db.select({ one: sql`1` }).from(linked))))).as("answer");
  const [row] = await db.with(linked).select().from(answer).limit(1);
  return row ? { ...toOwn(row), isNew: false } : null;
}

/** The pair's advisory-lock key: 63 bits of a hash of its ids (first votes on one pair take numbers one at a time). */
function pairLockKey(pair: Pair): bigint {
  return BigInt.asIntN(64, BigInt(`0x${createHash("sha256").update(`signature-number:${pair.podcastId}:${pair.nomineeProfileId}`).digest("hex").slice(0, 16)}`));
}

/** How many fresh invite codes a vote offers: the statement keeps the first no signature holds. */
const CODE_CANDIDATES = 6;

/**
 * The first vote's write as ONE statement, run under the pair's lock (`recordSignature`). The
 * address's signature on the pair is `existing`; the insert conflicts on that same pair-and-address
 * key, so a signature that exists only takes the signer's profile when it had none (`do update …
 * where`) and comes back as it was. A new row gets the first of a few fresh invite codes no signature
 * holds and the next number on the pair (that scan is skipped when the address already signed), under
 * an id minted by the caller: a row back with that id is the new vote. No row at all: another
 * request's first vote from this address committed after this statement's snapshot.
 */
function writeSignature(db: Db, input: SignatureInput, email: string, newId: string) {
  const { pair, signer } = input;
  const existing = db.$with("existing").as(db.select(OWN_COLUMNS).from(ns).where(and(inPair(pair), eq(ns.email, email))).limit(1));
  const candidates = Array.from({ length: CODE_CANDIDATES }, newInviteCode);
  const codes = sql.join(
    candidates.map((code, i) => sql`(${code}::text, ${i}::int)`),
    sql`, `,
  );
  // All taken (never seen): the last one, and the unique index refuses it as before.
  const lastCode = sql`${candidates[CODE_CANDIDATES - 1]}::text`;
  const written = db.$with("written").as(
    db
      .insert(ns)
      .values({
        id: newId,
        podcastId: pair.podcastId,
        nomineeProfileId: pair.nomineeProfileId,
        signerId: signer.profileId,
        firstName: signer.firstName,
        lastName: signer.lastName,
        email,
        displayName: signer.displayName,
        isPublic: input.isPublic,
        comment: input.comment?.trim() || null,
        ipHash: input.ipHash,
        // The first candidate no signature holds (an anti-join, a probe of the unique index per candidate).
        inviteCode: sql`coalesce((select t.c from (values ${codes}) as t(c, o) where not exists (select 1 from ${ns} where ${ns.inviteCode} = t.c) order by t.o limit 1), ${lastCode})`,
        referrerCode: input.referrerCode,
        signatureNumber: sql`(select coalesce(max(${ns.signatureNumber}), 0)::int + 1 from ${ns} where ${inPair(pair)} and not exists (select 1 from ${existing}))`,
        source: input.source,
        contentUrl: input.contentUrl ?? null,
        ...(input.createdAt ? { createdAt: input.createdAt } : {}),
      })
      .onConflictDoUpdate({
        target: [ns.podcastId, ns.email, ns.nomineeProfileId],
        set: { signerId: sql`excluded.signer_id` },
        setWhere: sql`${ns.signerId} is null and excluded.signer_id is not null`,
      })
      .returning(OWN_COLUMNS),
  );
  // The written row, else the one that was there (a union inside the statement's WITH, both CTEs in scope).
  const answer = db.select().from(written).unionAll(db.select().from(existing).where(notExists(db.select({ one: sql`1` }).from(written)))).as("answer");
  return db.with(existing, written).select().from(answer);
}

/**
 * THE VOTE (the core every vote goes through): one signature per (pair, address). An address that
 * already signed gets its signature back (`isNew: false`), linked to the signer's profile when it had
 * none: one statement (`repeatVote`). A first vote gets an unused invite code and the pair's next
 * number (`writeSignature`) inside a transaction that first holds the pair's advisory lock, so
 * concurrent first votes on one pair never share a number: `MAX + 1` must be read by a statement that
 * starts after the previous holder committed (READ COMMITTED takes the snapshot per statement). Round
 * trips: a repeat 1; a first vote 4 (the repeat check, BEGIN + the lock in one flight, the insert,
 * COMMIT). Two first votes from one address racing: the loser reads the winner's row back. Pass a
 * transaction as `db` to make the vote part of a larger write (a claim): the lock joins it.
 */
export async function recordSignature(db: Db, input: SignatureInput): Promise<RecordedVote> {
  const email = input.signer.email.trim().toLowerCase();
  if (!email) throw new AppError("invalid_input", { details: { email: "missing" } });
  return (await repeatVote(db, input.pair, email, input.signer.profileId)) ?? firstVote(db, input, email);
}

/** A vote from an address with no signature on the pair yet (`recordSignature`'s second half; a caller that already looked goes straight here). */
async function firstVote(db: Db, input: SignatureInput, email: string): Promise<RecordedVote> {
  const newId = randomUUID();
  let failure: unknown = null;
  try {
    // A first vote takes the pair's next number: under the pair's lock, in its own statement after it.
    const [row] = await withAdvisoryLock(db, pairLockKey(input.pair), (tx) => writeSignature(tx, input, email, newId));
    if (row) return { ...toOwn(row), isNew: row.id === newId };
  } catch (error) {
    // An invite code taken between the statement's check and its insert: no vote, unless the race was the address's.
    if (!isUniqueViolation(error)) throw error;
    failure = error;
  }
  const raced = await repeatVote(db, input.pair, email, input.signer.profileId);
  if (raced) return raced;
  throw failure ?? new AppError("conflict", { details: { email: "signature_gone" } });
}

/** A fan's public vote, cast in the app. */
export async function castPublicVote(db: Db, input: VoteInput): Promise<RecordedVote> {
  return recordSignature(db, { ...input, isPublic: true, source: "app" });
}

/** A fan's private vote (counted, never named), cast in the app. */
export async function castPrivateVote(db: Db, input: VoteInput): Promise<RecordedVote> {
  return recordSignature(db, { ...input, isPublic: false, source: "app" });
}

/** A vote an admin adds on someone's behalf (the hub's bulk tool), marked as the admin's. */
export async function addVoteAsAdmin(
  db: Db,
  input: { pair: Pair; signer: Signer; isPublic: boolean; comment: string | null; contentUrl?: string | null; actor: AdminActor },
): Promise<RecordedVote> {
  if (!input.actor.isAdmin) throw new AppError("forbidden");
  const { pair, signer, isPublic, comment, contentUrl } = input;
  return recordSignature(db, { pair, signer, isPublic, comment, contentUrl, ipHash: null, referrerCode: null, source: "admin" });
}

/** The platforms an imported vote can come from: anything but the app itself. */
export type ImportSource = Exclude<VoteSource, "app">;

/**
 * A vote found on another platform (a scraped post), dated as the post. Beyond the core's
 * address check, the same person or the same post on this pair is already a vote: either comes
 * back as it is (`isNew: false`), so a re-import never adds a second.
 */
export async function importVote(
  db: Db,
  input: { pair: Pair; signer: Signer; source: ImportSource; contentUrl: string | null; createdAt: string | null; comment: string | null },
): Promise<RecordedVote> {
  const { pair, signer, contentUrl } = input;
  const same = [signer.profileId ? eq(ns.signerId, signer.profileId) : null, contentUrl ? eq(ns.contentUrl, contentUrl) : null].filter((c) => c !== null);
  if (same.length) {
    const [row] = await db.select(OWN_COLUMNS).from(ns).where(and(inPair(pair), or(...same))).limit(1);
    if (row) return { ...toOwn(row), isNew: false };
  }
  return recordSignature(db, {
    pair,
    signer,
    isPublic: true,
    comment: input.comment,
    ipHash: null,
    referrerCode: null,
    source: input.source,
    contentUrl,
    createdAt: input.createdAt,
  });
}

/**
 * The vote's public listing follows the backer's choice (a pledge's one public-name toggle), on a
 * signature that belongs to them or to nobody yet; anyone else's is `vote_not_yours`.
 */
export async function updateSignatureListing(
  db: Db,
  input: { signatureId: string; signerId: string; displayName: string; isPublic: boolean },
): Promise<{ id: string }> {
  const rows = await db
    .update(ns)
    .set({ signerId: input.signerId, displayName: input.displayName, isPublic: input.isPublic, updatedAt: sql`now()` })
    .where(and(eq(ns.id, input.signatureId), or(isNull(ns.signerId), eq(ns.signerId, input.signerId))))
    .returning({ id: ns.id });
  if (rows[0]) return rows[0];
  const [exists] = await db.select({ id: ns.id }).from(ns).where(eq(ns.id, input.signatureId)).limit(1);
  throw new AppError(exists ? "vote_not_yours" : "not_found", { details: { signatureId: input.signatureId } });
}

/**
 * THE VOTE A PLEDGE STANDS ON (its own operation): the verified backer's signature on the pair, by
 * profile or address, else a new one; either way its listing follows the pledge's public choice.
 * The backer is a profile id `guard` verified from their Supabase token; the address and the names
 * come from that profile (names the fan typed win). One read (the backer and their signature
 * together), then one write (an existing signature's listing, 1 round trip; a new vote, the core's
 * first-vote write under the pair's lock, 3). Each path writes exactly once (a new signature is inserted with
 * the listing; an existing one takes it in one update; a refused one is left as it was), so a vote is
 * never left listed against the backer's choice without a transaction around them.
 */
export async function castBackerVote(
  db: Db,
  input: { pair: Pair; backerId: string; typed: { firstName: string; lastName: string }; isPublic: boolean; ipHash: string | null },
): Promise<RecordedVote> {
  const { pair, backerId, isPublic } = input;
  // `getViewerSignature`'s rule (by profile or address, the oldest first), keyed on the backer's row.
  const mine = db
    .select({ ...OWN_COLUMNS })
    .from(ns)
    .where(and(inPair(pair), or(eq(ns.signerId, profiles.id), eq(ns.email, sql`lower(${profiles.email})`))))
    .orderBy(ns.createdAt)
    .limit(1)
    .as("mine");
  const [backer] = await db
    .select({ email: profiles.email, firstName: profiles.firstName, lastName: profiles.lastName, signatureId: mine.id, inviteCode: mine.inviteCode, signatureNumber: mine.signatureNumber, comment: mine.comment })
    .from(profiles)
    .leftJoinLateral(mine, sql`true`)
    .where(eq(profiles.id, backerId))
    .limit(1);
  if (!backer?.email) throw new AppError("sign_in", { details: { reason: "backer_without_email" } });
  const names = { firstName: input.typed.firstName.trim() || backer.firstName || "", lastName: input.typed.lastName.trim() || backer.lastName || "" };
  const signer: Signer = { profileId: backerId, email: backer.email, firstName: names.firstName || "Supporter", lastName: names.lastName, displayName: pledgeDisplayName(names, isPublic) };
  const listing = { signerId: backerId, displayName: signer.displayName, isPublic };
  if (backer.signatureId) {
    await updateSignatureListing(db, { ...listing, signatureId: backer.signatureId });
    return { ...toOwn({ id: backer.signatureId, inviteCode: backer.inviteCode, signatureNumber: backer.signatureNumber, comment: backer.comment }), isNew: false };
  }
  // The read above found no signature: straight to the first-vote write (the core's own repeat check would read it again).
  const vote = await firstVote(db, { pair, signer, isPublic, comment: null, ipHash: input.ipHash, referrerCode: null, source: "app" }, signer.email.trim().toLowerCase());
  // Only a race: the address's first vote landed between the read and the write.
  if (!vote.isNew) await updateSignatureListing(db, { ...listing, signatureId: vote.id });
  return vote;
}

/** The signer's words on their own signature on this pair (their profile, or the address they voted with). */
export async function setSignatureComment(db: Db, input: { pair: Pair; signatureId: string; viewer: ViewerKey; comment: string }): Promise<CommentedSignature> {
  const { profileId, email } = input.viewer;
  const mine = [profileId ? eq(ns.signerId, profileId) : null, email ? eq(ns.email, email.toLowerCase()) : null].filter((c) => c !== null);
  if (!mine.length) throw new AppError("not_found", { details: { signatureId: input.signatureId } });
  const [row] = await db
    .update(ns)
    .set({ comment: input.comment.trim() || null, updatedAt: sql`now()` })
    .where(and(eq(ns.id, input.signatureId), inPair(input.pair), or(...mine)))
    .returning({
      id: ns.id,
      email: ns.email,
      firstName: ns.firstName,
      lastName: ns.lastName,
      displayName: ns.displayName,
      isPublic: ns.isPublic,
      signerId: ns.signerId,
    });
  if (!row) throw new AppError("not_found", { details: { signatureId: input.signatureId } });
  return { ...row, isPublic: row.isPublic !== false };
}

/** An admin removes a signature from its pair, with its videos (the hub's moderation). */
export async function removeSignature(db: Db, input: { pair: Pair; signatureId: string; actor: AdminActor }): Promise<{ id: string }> {
  if (!input.actor.isAdmin) throw new AppError("forbidden");
  return db.transaction(async (txn) => {
    const tx = txn as unknown as Db;
    const [row] = await tx.select({ id: ns.id }).from(ns).where(and(eq(ns.id, input.signatureId), inPair(input.pair))).limit(1);
    if (!row) throw new AppError("not_found", { details: { signatureId: input.signatureId } });
    await tx.delete(nominationVideos).where(eq(nominationVideos.signatureId, row.id));
    await tx.delete(ns).where(eq(ns.id, row.id));
    return { id: row.id };
  });
}
