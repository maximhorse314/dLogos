import { and, eq, exists, isNotNull } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import {
  nominationBoosts,
  nominationCatalystResearch,
  nominationCatalysts,
  nominationShares,
  nominationSignatures,
  nominationUpdates,
  nominationVideos,
  podcastEmbeddedMedia,
  podcastNominationMetadata,
  podcastNominationResearch,
  podcastPledges,
  profiles,
  topics,
} from "@/db/schema";
import type { Db } from "@/db/client";

/**
 * Folding one person into another: when a signed-in account claims an X handle a reserved
 * (scraped) profile holds, the reserved profile's votes and content move to the account. Nominee
 * content references profiles with ON DELETE RESTRICT, so the order is fixed: free the handle on the
 * old row, give it to the survivor, move the content, then delete the old row.
 */

/**
 * Moves every row keyed to the person (signatures, the nomination content, catalyst links, topics,
 * pledges and boosts) from one profile to another, in one transaction. The Drizzle port of the
 * database function `reparent_nominee_content` (its latest definition, migration
 * 20260928120000), statement for statement and in its order: where the target already holds a
 * catalyst link or a research record that the move would duplicate (a unique index), the target's
 * row wins and the moving one is dropped first.
 */
export async function reparentPerson(db: Db, { fromId, toId }: { fromId: string; toId: string }): Promise<void> {
  if (!fromId || !toId || fromId === toId) throw new Error("reparentPerson: distinct non-null profile ids required");
  const cat = alias(nominationCatalysts, "target_catalyst");
  const research = alias(nominationCatalystResearch, "target_research");
  await db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    await t.update(nominationSignatures).set({ nomineeProfileId: toId }).where(eq(nominationSignatures.nomineeProfileId, fromId));

    // A catalyst linked under both nominees would break the per-person unique index once the nominee rows move.
    await t
      .delete(nominationCatalysts)
      .where(
        and(
          eq(nominationCatalysts.nomineeProfileId, fromId),
          isNotNull(nominationCatalysts.catalystProfileId),
          exists(
            t
              .select({ one: cat.id })
              .from(cat)
              .where(and(eq(cat.nomineeProfileId, toId), eq(cat.podcastId, nominationCatalysts.podcastId), eq(cat.catalystProfileId, nominationCatalysts.catalystProfileId))),
          ),
        ),
      );

    await t.update(nominationVideos).set({ nomineeProfileId: toId }).where(eq(nominationVideos.nomineeProfileId, fromId));
    await t.update(nominationCatalysts).set({ nomineeProfileId: toId }).where(eq(nominationCatalysts.nomineeProfileId, fromId));
    await t.update(nominationUpdates).set({ nomineeProfileId: toId }).where(eq(nominationUpdates.nomineeProfileId, fromId));
    await t.update(podcastNominationMetadata).set({ nomineeProfileId: toId }).where(eq(podcastNominationMetadata.nomineeProfileId, fromId));
    await t.update(podcastEmbeddedMedia).set({ nomineeProfileId: toId }).where(eq(podcastEmbeddedMedia.nomineeProfileId, fromId));
    await t.update(nominationShares).set({ nomineeProfileId: toId }).where(eq(nominationShares.nomineeProfileId, fromId));
    await t.update(podcastNominationResearch).set({ nomineeProfileId: toId }).where(eq(podcastNominationResearch.nomineeProfileId, fromId));

    // The research record follows the nominee; the target's record wins.
    await t
      .delete(nominationCatalystResearch)
      .where(
        and(
          eq(nominationCatalystResearch.nomineeProfileId, fromId),
          exists(t.select({ one: research.podcastId }).from(research).where(and(eq(research.nomineeProfileId, toId), eq(research.podcastId, nominationCatalystResearch.podcastId)))),
        ),
      );
    await t.update(nominationCatalystResearch).set({ nomineeProfileId: toId }).where(eq(nominationCatalystResearch.nomineeProfileId, fromId));

    // A catalyst link follows the person too; dropped where the target is already a catalyst on that nomination.
    await t
      .delete(nominationCatalysts)
      .where(
        and(
          eq(nominationCatalysts.catalystProfileId, fromId),
          exists(
            t
              .select({ one: cat.id })
              .from(cat)
              .where(and(eq(cat.catalystProfileId, toId), eq(cat.podcastId, nominationCatalysts.podcastId), eq(cat.nomineeProfileId, nominationCatalysts.nomineeProfileId))),
          ),
        ),
      );
    await t.update(nominationCatalysts).set({ catalystProfileId: toId }).where(eq(nominationCatalysts.catalystProfileId, fromId));

    // Topics, pledges and boosts follow the person too (SET NULL keys, but orphaning them would lose attribution).
    await t.update(topics).set({ speakerProfileId: toId }).where(eq(topics.speakerProfileId, fromId));
    await t.update(podcastPledges).set({ nomineeProfileId: toId }).where(eq(podcastPledges.nomineeProfileId, fromId));
    await t.update(nominationBoosts).set({ nomineeProfileId: toId }).where(eq(nominationBoosts.nomineeProfileId, fromId));
  });
}

/**
 * The fold, in one transaction: `fromId` (holding `xHandle`) loses the handle and its username (the
 * username trigger only regenerates on a non-null handle), `toId` takes the handle plus `survivorSet`,
 * the content moves, and the old row is deleted (only when it is still `reserved`, if `onlyReserved`).
 * Returns the survivor's id.
 */
export async function mergeReservedProfile(
  db: Db,
  input: { fromId: string; toId: string; survivorSet: Partial<typeof profiles.$inferInsert>; onlyReserved: boolean },
): Promise<void> {
  await db.transaction(async (tx) => {
    const t = tx as unknown as Db;
    await t.update(profiles).set({ xHandle: null, username: null }).where(eq(profiles.id, input.fromId));
    await t.update(profiles).set(input.survivorSet).where(eq(profiles.id, input.toId));
    await reparentPerson(t, { fromId: input.fromId, toId: input.toId });
    await t
      .delete(profiles)
      .where(input.onlyReserved ? and(eq(profiles.id, input.fromId), eq(profiles.profileType, "reserved")) : eq(profiles.id, input.fromId));
  });
}
