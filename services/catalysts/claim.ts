import { and, eq, inArray, isNotNull } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationCatalysts as nc, profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { catalystPath } from "@/lib/catalysts/paths";
import { newRefCode } from "@/lib/catalysts/refCode";
import type { XIdentity } from "@/lib/catalysts/xIdentity";
import { castPublicVote } from "@/services/votes";
import { loadChampionVote } from "./championVote";
import { isUniqueViolation, REF_CODE_INDEX } from "./db";
import type { ClaimOutcome, ClaimResult, ClaimedNomination } from "./types";

/**
 * A CLAIM: the person proved (Sign in with X) that they own the handle we invited, so
 * every open invite for that handle becomes theirs at once.
 *
 * The caller passes the identity read from the Supabase user (`xIdentityOf`) and the
 * claimer's own profile id; nothing here comes from the request body. Only invited rows
 * are claimable: a researched catalyst who never asked for the conversation is not made
 * a champion by signing in.
 *
 * The claimed row points at the claimer's profile when that profile holds the verified
 * handle. Usually it already does: signing in with X folds the scraped profile into the
 * new account (`reparent_nominee_content` moves `catalyst_profile_id`). If the claimer's
 * profile already has its own row on that nomination, the invite is folded into that
 * row and removed. A claimer whose profile does not hold the handle leaves the row where
 * it is, because `/c/<handle>` resolves through the handle and would otherwise 404.
 */

interface InviteRow {
  id: string;
  podcastId: string;
  nomineeProfileId: string;
  invitedAt: string | null;
  claimedAt: string | null;
  refCode: string | null;
  supportProofUrl: string | null;
  supportQuote: string | null;
  supportPostedAt: string | null;
}

const INVITE_COLUMNS = {
  id: nc.id,
  podcastId: nc.podcastId,
  nomineeProfileId: nc.nomineeProfileId,
  invitedAt: nc.invitedAt,
  claimedAt: nc.claimedAt,
  refCode: nc.refCode,
  supportProofUrl: nc.supportProofUrl,
  supportQuote: nc.supportQuote,
  supportPostedAt: nc.supportPostedAt,
};

type ClaimPatch = { claimedAt: string; claimSource: "x"; supported: true; refCode: string; catalystProfileId?: string };

export async function claimCatalystInvites(
  db: Db,
  {
    identity,
    profileId,
    profileHandle,
    now = () => new Date(),
  }: { identity: XIdentity; profileId: string; profileHandle: string | null; now?: () => Date },
): Promise<ClaimResult> {
  const holders = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.xHandle, identity.handle));
  const profileIds = Array.from(new Set([profileId, ...holders.map((p) => p.id)]));
  const invites: InviteRow[] = await db
    .select(INVITE_COLUMNS)
    .from(nc)
    .where(and(inArray(nc.catalystProfileId, profileIds), isNotNull(nc.invitedAt)));
  if (invites.length === 0) throw new AppError("not_invited", { details: { handle: identity.handle } });

  const claimedAt = now().toISOString();
  const repoint = profileHandle?.toLowerCase() === identity.handle;
  const nominations: ClaimedNomination[] = [];
  for (const row of invites) {
    if (row.claimedAt) {
      nominations.push(toClaimed(row, row.refCode ?? "", false));
      continue;
    }
    const patch: ClaimPatch = {
      claimedAt,
      claimSource: "x",
      supported: true,
      refCode: row.refCode ?? newRefCode(),
      ...(repoint ? { catalystProfileId: profileId } : {}),
    };
    const outcome = await claimRow(db, row, patch, profileId);
    nominations.push(toClaimed({ ...row, id: outcome.id }, outcome.refCode, true));
  }

  const handleOnly = { x_handle: identity.handle, slug: null };
  return { handle: identity.handle, pagePath: catalystPath(handleOnly)!, nominations };
}

/**
 * One invite claimed: the row that now holds the claim and its rally code. Each attempt runs in its
 * own savepoint, so a unique violation (a rally code collision, the claimer's own row) leaves the
 * claim's transaction usable. Anything else throws.
 */
async function claimRow(db: Db, row: InviteRow, patch: ClaimPatch, profileId: string): Promise<{ id: string; refCode: string }> {
  const update = (p: ClaimPatch) =>
    db.transaction(async (sp) => {
      await sp.update(nc).set(p).where(eq(nc.id, row.id));
    });
  try {
    await update(patch);
    return { id: row.id, refCode: patch.refCode };
  } catch (error) {
    if (!isUniqueViolation(error)) throw error;
    if (isUniqueViolation(error, REF_CODE_INDEX)) {
      // A rally code collision (8 characters from 36): draw another once.
      const retry = { ...patch, refCode: newRefCode() };
      try {
        await update(retry);
        return { id: row.id, refCode: retry.refCode };
      } catch (again) {
        if (!isUniqueViolation(again) || isUniqueViolation(again, REF_CODE_INDEX)) throw again;
      }
    }
    // The claimer already has their own row on this nomination: fold the invite into it.
    return foldIntoExistingRow(db, row, profileId, patch);
  }
}

function toClaimed(row: InviteRow, refCode: string, newlyClaimed: boolean): ClaimedNomination {
  return {
    catalystId: row.id,
    podcastId: row.podcastId,
    nomineeProfileId: row.nomineeProfileId,
    refCode,
    newlyClaimed,
  };
}

/** Folds the invite into the claimer's own row on the nomination, in one transaction. */
async function foldIntoExistingRow(db: Db, invite: InviteRow, profileId: string, patch: ClaimPatch): Promise<{ id: string; refCode: string }> {
  return db.transaction(async (tx) => {
    const [mine] = await tx
      .select({ id: nc.id, refCode: nc.refCode })
      .from(nc)
      .where(and(eq(nc.podcastId, invite.podcastId), eq(nc.nomineeProfileId, invite.nomineeProfileId), eq(nc.catalystProfileId, profileId)))
      .limit(1);
    if (!mine) throw new Error("the claimer's own row was not found");
    const refCode = mine.refCode ?? invite.refCode ?? patch.refCode;
    // Free the invite's unique values (ref code) before the surviving row takes them.
    await tx.delete(nc).where(eq(nc.id, invite.id));
    await tx
      .update(nc)
      .set({
        claimedAt: patch.claimedAt,
        claimSource: patch.claimSource,
        supported: true,
        refCode,
        invitedAt: invite.invitedAt,
        supportProofUrl: invite.supportProofUrl,
        supportQuote: invite.supportQuote,
        supportPostedAt: invite.supportPostedAt,
      })
      .where(eq(nc.id, mine.id));
    return { id: mine.id, refCode };
  });
}

/**
 * THE CLAIM (the claim action's operation): the handle comes from the X identity the signed-in
 * user proved (`xIdentityOf`, never the request), the claimer from their Supabase user id. Every
 * open invite for the handle becomes theirs, and championing counts as their vote: each nomination
 * this call newly claimed gets their public vote (`votes.castPublicVote`). One transaction: the
 * claim and its votes land together or not at all. A claimer with no address on file is a
 * champion without a vote.
 */
export async function claimCatalyst(
  db: Db,
  input: { identity: XIdentity | null; supabaseUserId: string; accountEmail: string | null; ipHash: string | null; now?: () => Date },
): Promise<ClaimOutcome> {
  const { identity } = input;
  if (!identity) throw new AppError("x_required");
  return db.transaction(async (txn) => {
    const tx = txn as unknown as Db;
    const [claimer] = await tx
      .select({ id: profiles.id, xHandle: profiles.xHandle, email: profiles.email, firstName: profiles.firstName, lastName: profiles.lastName, username: profiles.username })
      .from(profiles)
      .where(eq(profiles.supabaseUserId, input.supabaseUserId))
      .limit(1);
    if (!claimer) throw new AppError("profile_missing");

    const claimed = await claimCatalystInvites(tx, { identity, profileId: claimer.id, profileHandle: claimer.xHandle, now: input.now });
    const ballot = await loadChampionVote(tx, {
      nominations: claimed.nominations,
      voter: { profileId: claimer.id, email: claimer.email ?? input.accountEmail, firstName: claimer.firstName, lastName: claimer.lastName, username: claimer.username },
    });
    const votes: ClaimOutcome["votes"] = [];
    for (const target of ballot?.targets ?? []) {
      const { voter } = ballot!;
      const vote = await castPublicVote(tx, {
        pair: { podcastId: target.podcast.id, nomineeProfileId: target.nominee.id },
        signer: {
          profileId: voter.profileId,
          email: voter.email,
          firstName: voter.firstName?.trim() || "Supporter",
          lastName: voter.lastName?.trim() ?? "",
          displayName: voter.firstName?.trim() || voter.username?.trim() || "Supporter",
        },
        comment: null,
        ipHash: input.ipHash,
        referrerCode: null,
      });
      votes.push({ target, vote });
    }
    return { ...claimed, claimerId: claimer.id, votes };
  });
}
