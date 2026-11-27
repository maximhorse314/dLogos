/** @jest-environment node */
import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import { NotificationType, type NotificationRow } from "@/interfaces/notification";
import type { InboxPage } from "@/services/notifications";
import { INBOX_FIT_ID, INBOX_FIT_ROOT, inboxFitVars } from "../inboxFit";

const NOW = new Date("2026-10-22T12:00:00Z");
const row = (i: number, over: Partial<NotificationRow> = {}): NotificationRow => ({
  id: i,
  type: NotificationType.NOMINATION_SIGNED,
  severity: "info" as NotificationRow["severity"],
  message: null,
  metadata: { podcast_name: "The Lex Fridman Podcast", guest_name: `Guest ${i}`, podcast_slug: "lex", guest_slug: `g${i}` },
  read: i % 2 === 0,
  read_at: null,
  created_at: new Date(NOW.getTime() - i * 36 * 60 * 60 * 1000).toISOString(),
  ...over,
});
const page = (rows: NotificationRow[], next: string | null = null): InboxPage => ({ notifications: rows, unread_count: 0, next_cursor: next });
const px = (v: string | number) => parseFloat(String(v));
const heights = (vars: Record<string, string | number>) => ({ m: px(vars["--nf-l-m"]), d: px(vars["--nf-l-d"]), shown: vars["--nf-v"] });

it("every answer shows the bones; a failed read is the error line, an empty inbox the empty state", () => {
  expect(heights(inboxFitVars(null, NOW))).toEqual({ m: 49, d: 49, shown: "visible" });
  const empty = heights(inboxFitVars(page([]), NOW));
  // 64 + 200 (the player) + 8 + the line(s) + 64; the phone's 358 px wraps the line.
  expect(empty.d).toBe(64 + 200 + 8 + 20 + 64);
  expect(empty.m).toBeGreaterThanOrEqual(empty.d);
});

it("grows with the rows, the day buckets and 'Show older'; a phone's narrower column is taller", () => {
  const few = heights(inboxFitVars(page([row(1), row(2)]), NOW));
  const many = heights(inboxFitVars(page(Array.from({ length: 30 }, (_, i) => row(i + 1))), NOW));
  const more = heights(inboxFitVars(page(Array.from({ length: 30 }, (_, i) => row(i + 1)), "cursor"), NOW));
  expect(many.d).toBeGreaterThan(few.d);
  expect(more.d).toBeGreaterThan(many.d);
  expect(many.m).toBeGreaterThanOrEqual(many.d);
});

it("a fan's fullest first page is still one small <style>", () => {
  const rows = Array.from({ length: 50 }, (_, i) => row(i + 1, { message: "x ".repeat(300) }));
  expect(fitStyleBytes(INBOX_FIT_ROOT, INBOX_FIT_ID, inboxFitVars(page(rows, "c"), NOW))).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
});
