import { eq } from "drizzle-orm";
import type { Db } from "@/db/client";
import { nominationCatalysts as nc, profiles } from "@/db/schema";
import { AppError } from "@/lib/errors";
import { bareHandle, toHandle } from "@/services/profiles/identity";
import { resolvePerson, type PersonRow as ProfileRow } from "@/services/profiles";
import { addCatalysts } from "./add";
import { removeCatalyst } from "./admin";
import { listCatalysts } from "./list";
import { catalystInviteDeps } from "./inviteDeps";
import { findOrCreateCatalystProfile, type CatalystProfileDeps } from "./profiles";
import type { CatalystPerson, NominationCatalyst } from "./types";

/**
 * A CATALYST ADDED BY HAND, BY X HANDLE (the share step's +, docs/routes/nominate.md): a variant of
 * `addCatalysts`, and its undo. Who may call them is the action's guard (`role`, CLAUDE.md §3 rule 19),
 * not this; that a row is the caller's own is part of the write, so it is checked here.
 */

/** The caller's profile id, by their Supabase user. */
async function profileIdOf(db: Db, userId: string | null): Promise<string | null> {
  if (!userId) return null;
  const [row] = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.supabaseUserId, userId)).limit(1);
  return row?.id ?? null;
}

/**
 * Add the person behind `handle` to the nomination (the show's id, the guest's profile slug), credited
 * to the adder's profile (`created_by`, found by their Supabase user). Throws `nomination_not_found`,
 * `handle_required`, `catalyst_name_taken` and the profile's (`x_account_not_found`, `x_unavailable`).
 * `added` is false when they were already on the list; `catalyst` is their row as the nomination's
 * list reads it (null past the list's first page).
 */
export async function addCatalystByHandle(
  db: Db,
  input: { podcastId: string; nominee: string; handle: string; addedByUserId: string | null; deps?: CatalystProfileDeps },
): Promise<{ catalystId: string; added: boolean; catalyst: NominationCatalyst | null; person: CatalystPerson; madePerson: ProfileRow | null }> {
  const nominee = await resolvePerson(db, input.nominee);
  if (!nominee) throw new AppError("nomination_not_found");
  const handle = toHandle(input.handle);
  if (!handle) throw new AppError("handle_required");

  const addedBy = await profileIdOf(db, input.addedByUserId);
  const { person, made } = await findOrCreateCatalystProfile(db, { handle }, input.deps ?? catalystInviteDeps());
  const bare = bareHandle(person.handle ?? handle);
  const [added] = await addCatalysts(db, {
    podcastId: input.podcastId,
    nomineeProfileId: nominee.id,
    drafts: [
      {
        name: person.name,
        catalystProfileId: person.profileId,
        xHandle: bare,
        imageUrl: person.imageUrl,
        socialLinks: [{ platform: "x", url: `https://x.com/${bare}` }],
        createdBy: addedBy,
      },
    ],
  });
  if (added.status === "name_taken") throw new AppError("catalyst_name_taken", { details: { name: person.name } });
  const { catalysts } = await listCatalysts(db, { podcastId: input.podcastId, nomineeProfileId: nominee.id });
  const catalyst = catalysts.find((c) => c.id === added.id) ?? null;
  return { catalystId: added.id, added: added.status !== "listed", catalyst, person, madePerson: made ?? null };
}

/**
 * Take back a catalyst the caller added: only their own row (`created_by`), and only while it is a
 * plain add (never invited, claimed or championing since: those are the Admin Hub's to remove).
 * Throws `catalyst_not_found`, and `forbidden` for anyone else's row or one that moved on.
 */
export async function removeAddedCatalyst(db: Db, input: { catalystId: string; removedByUserId: string | null }): Promise<{ catalystId: string }> {
  const [row] = await db
    .select({ createdBy: nc.createdBy, invitedAt: nc.invitedAt, claimedAt: nc.claimedAt, supported: nc.supported })
    .from(nc)
    .where(eq(nc.id, input.catalystId))
    .limit(1);
  if (!row) throw new AppError("catalyst_not_found");
  const remover = await profileIdOf(db, input.removedByUserId);
  if (!remover || row.createdBy !== remover) throw new AppError("forbidden", { details: { reason: "not_yours" } });
  if (row.invitedAt || row.claimedAt || row.supported) throw new AppError("forbidden", { details: { reason: "moved_on" } });
  return removeCatalyst(db, { catalystId: input.catalystId });
}
