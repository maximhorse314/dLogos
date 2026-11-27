import { and, asc, eq } from "drizzle-orm";
import { customShareTemplates } from "@/db/schema";
import type { Db } from "@/db/client";
import type { NominationShareCard, NominationSubject } from "./types";

/** The nomination's own uploaded share cards (`custom_share_templates`), by slot. */
export async function listNominationShareCards(db: Db, subject: NominationSubject): Promise<NominationShareCard[]> {
  const rows = await db
    .select({ slot: customShareTemplates.slot, imageUrl: customShareTemplates.imageUrl, heroOrder: customShareTemplates.carouselPosition })
    .from(customShareTemplates)
    .where(
      and(
        eq(customShareTemplates.entityType, "nomination"),
        eq(customShareTemplates.podcastId, subject.podcastId),
        eq(customShareTemplates.profileId, subject.nomineeProfileId),
      ),
    )
    .orderBy(asc(customShareTemplates.slot));
  return rows.map((r) => ({ slot: r.slot, imageUrl: r.imageUrl, heroOrder: r.heroOrder ?? null }));
}
