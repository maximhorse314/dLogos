"use server";

import { z } from "zod";
import type { Envelope } from "@/types/api";
import { guard, ok, toEnvelope } from "@/lib/guard";
import { callService } from "@/lib/services/callService";
import { listInbox, markAllRead, markRead, type InboxPage } from "@/services/notifications";

/**
 * THE INBOX'S READ AND WRITES, over `services/notifications`. Each takes the fan's Supabase access
 * token (`guard` `fanToken`): notifications are addressed to the Supabase user, and the identity
 * cookie (mintable by the email-only login) is not that proof (docs/routes/account-pages.md). Each
 * keeps its route's rate limit and bucket (60 a minute).
 */

const MAX = 60;
const SIGN_IN = "Please sign in to see your notifications.";
const LOAD_FAILED = "Couldn't load your notifications. Please try again.";

/** One page of the inbox, newest first; `cursor` is the previous page's `next_cursor`. */
export async function loadInboxPage(accessToken: unknown, rawCursor: unknown): Promise<Envelope<InboxPage>> {
  try {
    const { input, fanId } = await guard(
      { cursor: rawCursor ?? null },
      {
        schema: z.object({ cursor: z.string().min(1).max(64).nullable() }),
        auth: "fanToken",
        token: accessToken,
        limit: { key: "/api/v2/notifications", max: MAX },
        messages: { invalid_input: LOAD_FAILED, sign_in: SIGN_IN },
      },
    );
    return ok(await callService(listInbox, { profileId: fanId!, cursor: input.cursor }, (r) => (r.ok ? {} : { message: LOAD_FAILED })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** A row opened: mark it read. */
export async function markInboxRowRead(accessToken: unknown, rawId: unknown): Promise<Envelope<{ id: number; read: boolean }>> {
  try {
    const { input, fanId } = await guard(
      { id: rawId },
      {
        schema: z.object({ id: z.number().int().positive() }),
        auth: "fanToken",
        token: accessToken,
        limit: { key: "/api/v2/notifications/read", max: MAX },
        messages: { invalid_input: "Couldn't mark that as read. Please try again.", sign_in: SIGN_IN },
      },
    );
    return ok(await callService(markRead, { profileId: fanId!, id: input.id }, (r) => (r.ok ? {} : { message: "Couldn't update the notification. Please try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}

/** "Mark all as read". */
export async function markInboxAllRead(accessToken: unknown): Promise<Envelope<{ updated_count: number }>> {
  try {
    const { fanId } = await guard({}, { schema: z.object({}), auth: "fanToken", token: accessToken, limit: { key: "/api/v2/notifications", max: MAX }, messages: { sign_in: SIGN_IN } });
    return ok(await callService(markAllRead, { profileId: fanId! }, (r) => (r.ok ? {} : { message: "Couldn't mark notifications as read. Please try again." })));
  } catch (error) {
    return toEnvelope(error);
  }
}
