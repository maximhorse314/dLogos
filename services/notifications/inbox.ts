import { and, desc, eq, lt, sql, type SQL } from "drizzle-orm";
import { notifications, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import { countOf } from "@/db/bundle";
import { AppError } from "@/lib/errors";
import type { NotificationRow } from "@/interfaces/notification";
import { notificationAssetKeys, toNotificationAssets, withNotificationAssets } from "./enrich";

/**
 * A fan's in-app inbox. Rows are addressed to the Supabase user (`notifications.to` =
 * `auth.users.id`); callers pass the verified fan's profile id (`guard` `fanToken`, or the identity
 * cookie for the shell's count) and every statement scopes to that profile's `supabase_user_id`
 * in SQL, so a caller can never reach another fan's rows. A profile with no Supabase user (a
 * wallet-only fan) has an empty inbox.
 */

export const DEFAULT_INBOX_LIMIT = 50;
export const MAX_INBOX_LIMIT = 100;

export interface InboxPage {
  notifications: NotificationRow[];
  /** Counted on the first page only (no cursor); `null` on later pages. */
  unread_count: number | null;
  next_cursor: string | null;
}

export interface InboxQuery {
  profileId: string;
  limit?: number;
  /** Exclusive `created_at` keyset cursor from the previous page. */
  cursor?: string | null;
  unreadOnly?: boolean;
}

/** `to` is this profile's Supabase user: one subselect, never a second round trip. */
const recipient = (profileId: string): SQL => eq(notifications.to, sql`(select ${profiles.supabaseUserId} from ${profiles} where ${profiles.id} = ${profileId})`);

const unread = eq(notifications.read, false);

/** The fan's unread count (the bell). */
export async function countUnread(db: Db, input: { profileId: string }): Promise<number> {
  const [row] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(notifications)
    .where(and(recipient(input.profileId), unread));
  return Number(row?.n ?? 0);
}

/**
 * THE INBOX PAGE RULE (builder, db/bundle.ts): the recipient's rows newest first, one past the page
 * (it says whether there is a next page), with each row's decorative assets (`./enrich`) and, on the
 * first page, the unread count as an uncorrelated scalar the statement runs once. Map with
 * `toInboxPage`.
 */
export function inboxPageQuery(db: Db, query: InboxQuery) {
  const limit = inboxLimit(query.limit);
  const cursor = query.cursor || null;
  const page = db
    .select({
      id: notifications.id,
      type: notifications.type,
      severity: notifications.severity,
      message: notifications.message,
      metadata: notifications.metadata,
      read: notifications.read,
      read_at: notifications.readAt,
      created_at: notifications.createdAt,
      ...notificationAssetKeys(),
    })
    .from(notifications)
    .where(and(recipient(query.profileId), cursor ? lt(notifications.createdAt, cursor) : undefined, query.unreadOnly ? unread : undefined))
    // The id breaks a tie in time, so the inner and outer orders agree (Postgres keeps no order through the joins).
    .orderBy(desc(notifications.createdAt), desc(notifications.id))
    .limit(limit + 1) // one extra row says whether there is a next page
    .as("inbox_page");
  return withNotificationAssets(db, page, {
    id: page.id,
    type: page.type,
    severity: page.severity,
    message: page.message,
    metadata: page.metadata,
    read: page.read,
    read_at: page.read_at,
    created_at: page.created_at,
    unread: (cursor ? sql<number | null>`null` : countOf(notifications, and(recipient(query.profileId), unread))).as("unread"),
  }).orderBy(desc(page.created_at), desc(page.id));
}

const inboxLimit = (limit: number | undefined) => Math.min(limit && limit > 0 ? Math.floor(limit) : DEFAULT_INBOX_LIMIT, MAX_INBOX_LIMIT);

type InboxRaw = Awaited<ReturnType<typeof inboxPageQuery>>[number];

/** The builder's rows as a page: the extra row dropped (it is the next cursor's proof), assets attached. */
export function toInboxPage(raws: InboxRaw[], query: InboxQuery): InboxPage {
  const limit = inboxLimit(query.limit);
  const hasMore = raws.length > limit;
  const page = (hasMore ? raws.slice(0, limit) : raws).map((r): NotificationRow => {
    const row = { id: r.id, type: r.type, severity: r.severity, message: r.message, metadata: r.metadata, read: !!r.read, read_at: r.read_at, created_at: r.created_at } as unknown as NotificationRow;
    const assets = toNotificationAssets(r as unknown as Parameters<typeof toNotificationAssets>[0]);
    return assets ? { ...row, assets } : row;
  });
  // The count rides on every row; an empty first page has none to carry it, and then nothing is unread.
  const unreadCount = query.cursor ? null : Number(raws[0]?.unread ?? 0);
  return { notifications: page, unread_count: unreadCount, next_cursor: hasMore ? page[page.length - 1].created_at : null };
}

/** One page, newest first, with the unread count on the first page and decorative assets attached: one statement. */
export async function listInbox(db: Db, query: InboxQuery): Promise<InboxPage> {
  return toInboxPage(await inboxPageQuery(db, query), query);
}

/** Marks one row read (or unread); `not_found` when it is not this fan's row. */
export async function markRead(db: Db, input: { profileId: string; id: number; read?: boolean }): Promise<{ id: number; read: boolean }> {
  const read = input.read ?? true;
  const updated = await db
    .update(notifications)
    .set({ read, readAt: read ? new Date().toISOString() : null })
    .where(and(eq(notifications.id, input.id), recipient(input.profileId)))
    .returning({ id: notifications.id });
  if (updated.length === 0) throw new AppError("not_found", { details: { notification: input.id } });
  return { id: input.id, read };
}

/** Marks every unread row read. */
export async function markAllRead(db: Db, input: { profileId: string }): Promise<{ updated_count: number }> {
  const updated = await db
    .update(notifications)
    .set({ read: true, readAt: new Date().toISOString() })
    .where(and(recipient(input.profileId), unread))
    .returning({ id: notifications.id });
  return { updated_count: updated.length };
}
