import { and, desc, eq, sql } from "drizzle-orm";
import { nominationUpdates as nu } from "@/db/schema";
import type { Db } from "@/db/client";
import { countOf, jsonObject, pageOf, rowColumns, rowOf } from "@/db/bundle";
import { AppError } from "@/lib/errors";
import type { NominationUpdateDraft, NominationUpdateEdit } from "@/schemas/nominationPage";
import { requirePageEditor } from "./access";
import { nominationKeys, type NominationRef } from "./pairKeys";
import type { NominationKeys, NominationSubject, NominationUpdate, NominationUpdatesPage, PageEditor } from "./types";

const COLUMNS = { id: nu.id, podcastId: nu.podcastId, title: nu.title, content: nu.content, createdAt: nu.createdAt, updatedAt: nu.updatedAt };

const inPair = (pair: NominationKeys) => and(eq(nu.podcastId, pair.podcastId), eq(nu.nomineeProfileId, pair.nomineeProfileId));

function toUpdate(row: { id: string; podcastId: string; title: string | null; content: string; createdAt: string | null; updatedAt: string | null }): NominationUpdate {
  return { id: row.id, podcast_id: row.podcastId, title: row.title ?? "", content: row.content, created_at: row.createdAt ?? "", updated_at: row.updatedAt ?? "" };
}

const MAX_LIMIT = 250;

/** THE UPDATES LIST (builder, `db/bundle.ts`): a nomination's updates, newest first, the first `limit` (at most 250). */
export function nominationUpdatesQuery(db: Db, input: { pair: NominationKeys; limit?: number }) {
  const page = db
    .select({ id: nu.id, at: nu.createdAt })
    .from(nu)
    .where(inPair(input.pair))
    .orderBy(desc(nu.createdAt), desc(nu.id))
    .limit(Math.min(Math.max(1, Math.trunc(input.limit ?? MAX_LIMIT)), MAX_LIMIT))
    .as("page");
  const order = [desc(page.at), desc(page.id)];
  const row = jsonObject({
    id: nu.id,
    podcast_id: nu.podcastId,
    title: sql`coalesce(${nu.title}, '')`,
    content: nu.content,
    created_at: sql`coalesce(${nu.createdAt}::text, '')`,
    updated_at: sql`coalesce(${nu.updatedAt}::text, '')`,
  });
  return db
    .select(rowColumns(row, order, countOf(nu, inPair(input.pair))))
    .from(page)
    .innerJoin(nu, eq(nu.id, page.id))
    .orderBy(...order);
}

/** A nomination's updates and how many there are (`nominationUpdatesQuery`): one statement. */
export async function listNominationUpdates(db: Db, input: { pair: NominationRef; limit?: number }): Promise<NominationUpdatesPage> {
  const { rows, total } = pageOf(await nominationUpdatesQuery(db, { pair: nominationKeys(input.pair), limit: input.limit }), rowOf<NominationUpdate>);
  return { updates: rows, total };
}

/** Post an update on a nomination page (an admin, through the hub). */
export async function postNominationUpdate(db: Db, input: { pair: NominationSubject; draft: NominationUpdateDraft; actor: PageEditor }): Promise<NominationUpdate> {
  await requirePageEditor(db, input.actor, input.pair.podcastId);
  const [row] = await db
    .insert(nu)
    .values({
      podcastId: input.pair.podcastId,
      nomineeProfileId: input.pair.nomineeProfileId,
      title: input.draft.title,
      content: input.draft.content,
      authorId: input.actor.profileId ?? null,
    })
    .returning(COLUMNS);
  return toUpdate(row);
}

/** Change an update's title or text; `not_found` when it is not one of this nomination's. */
export async function editNominationUpdate(
  db: Db,
  input: { pair: NominationSubject; updateId: string; edit: NominationUpdateEdit; actor: PageEditor },
): Promise<NominationUpdate> {
  await requirePageEditor(db, input.actor, input.pair.podcastId);
  const set = Object.fromEntries(Object.entries({ title: input.edit.title, content: input.edit.content }).filter(([, value]) => value !== undefined));
  const [row] = await db
    .update(nu)
    .set({ ...set, updatedAt: sql`now()` })
    .where(and(eq(nu.id, input.updateId), inPair(input.pair)))
    .returning(COLUMNS);
  if (!row) throw new AppError("not_found");
  return toUpdate(row);
}

/** Delete an update; `not_found` when it is not one of this nomination's. */
export async function deleteNominationUpdate(db: Db, input: { pair: NominationSubject; updateId: string; actor: PageEditor }): Promise<{ deleted: string }> {
  await requirePageEditor(db, input.actor, input.pair.podcastId);
  const [row] = await db
    .delete(nu)
    .where(and(eq(nu.id, input.updateId), inPair(input.pair)))
    .returning({ id: nu.id });
  if (!row) throw new AppError("not_found");
  return { deleted: row.id };
}
