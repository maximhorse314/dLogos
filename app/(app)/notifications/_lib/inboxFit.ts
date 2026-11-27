import { lineCount, textWidth, type FitFont } from "@/app/_shared/lib/textFit";
import type { SkeletonFitVars } from "@/app/_shared/lib/skeletonFit";
import type { NotificationRow } from "@/interfaces/notification";
import { formatCents } from "@/lib/pledging/shared";
import { renderCopy } from "@/lib/notifications/notificationCopy";
import { NOTIFICATION_FILTERS, treatmentFor } from "@/lib/notifications/notificationTreatments";
import type { InboxPage } from "@/services/notifications";
import { formatRelativeTime } from "@/utils/utils";

/**
 * THE INBOX'S SKELETON FIT (docs/playbooks/page.md §5, "Per viewer"; docs/routes/account-pages.md): the height of
 * the inbox's list part (the filters, the day buckets, the rows, "Show older") for the signed-in fan's first page,
 * at a phone (the 358 px column at 390) and from 561 px (the 712 px of the 760 px shell), as layout numbers only:
 * never a word, an id or a count of anything but lines. The inbox itself is read in the browser with the fan's
 * Supabase token (`loadNotificationsInbox`); this fit reads the identity cookie's profile's first page on the
 * server (`viewerHoles.tsx`), the bounded exception the pledges fit set. Text heights count their lines with
 * `textFit` at the text column's real width (Author, the page's face); the fixed parts are `notifications.module.css`'s
 * own, measured on the demo build (docs/routes/account-pages.md).
 */

type Width = "m" | "d";
const ROW = { m: 358, d: 712 } as const;
const PAD = { m: { y: 14, x: 12, gap: 12 }, d: { y: 16, x: 16, gap: 16 } } as const;
/** The page wears `explore.module.css`'s `.root`, whose `--sans` is Author. */
const font = (size: number, weight = 400): FitFont => ({ face: "author", weight, size });

/** Lines of the lead line, its subject's name in bold (600, the first occurrence), wrapped at spaces. */
function leadLines(lead: string, emphasis: string | null, width: number): number {
  const at = emphasis ? lead.indexOf(emphasis) : -1;
  const regular = font(15);
  const bold = font(15, 600);
  const space = textWidth(" ", regular);
  let lines = 1;
  let used = 0;
  let offset = 0;
  for (const word of lead.split(" ")) {
    const inBold = at >= 0 && offset >= at && offset < at + emphasis!.length;
    offset += word.length + 1;
    if (!word) continue;
    const w = textWidth(word, inBold ? bold : regular);
    if (used > 0 && used + space + w > width) {
      lines += 1;
      used = w;
    } else used = used > 0 ? used + space + w : w;
  }
  return lines;
}

/** The filter pills (13 px, 600, `6px 14px`, a border; `gap: 8px`, wrapping). */
function filterRows(w: Width): number {
  let rows = 1;
  let used = 0;
  for (const { label } of NOTIFICATION_FILTERS) {
    const pill = textWidth(label, font(13, 600)) + 28 + 2;
    if (used > 0 && used + 8 + pill > ROW[w]) {
      rows += 1;
      used = pill;
    } else used += (used > 0 ? 8 : 0) + pill;
  }
  return rows;
}

/** The subject lockup's box: the badge alone, the hexagon, or person → arrow → show (38 + 22 + 38, `gap: 6px`); 6 px for the badge's overhang. */
function lockup(subject: string): { width: number; height: number } {
  if (subject === "none") return { width: 44, height: 44 };
  if (subject === "actor") return { width: 46, height: 46 };
  return { width: 38 + 6 + 22 + 6 + 38 + 6, height: 44 };
}

function rowHeight(n: NotificationRow, now: Date, w: Width): number {
  const pad = PAD[w];
  const copy = renderCopy(n, n.assets);
  const mark = lockup(treatmentFor(n.type).subject);
  const amount = copy.amount ? (typeof copy.amount.cents === "number" ? formatCents(copy.amount.cents) : (copy.amount.label ?? "")) : null;
  const violet = copy.amount?.tone === "violet";
  const amountFont = violet ? font(12, 550) : font(15, 600);
  const time = formatRelativeTime(n.created_at, now);
  const railWidth = Math.max(amount ? textWidth(amount, amountFont) : 0, textWidth(time, font(12)), 8);
  const railHeight = 2 + (amount ? amountFont.size * 1.5 + 3 : 0) + 18 + 3 + (n.read ? 8 : 10);
  const text = ROW[w] - 2 - 2 * pad.x - mark.width - railWidth - 2 * pad.gap;
  const textHeight =
    1 +
    leadLines(copy.lead, copy.emphasis, text) * 15 * 1.42 +
    (copy.detail ? 3 + lineCount(copy.detail, text, font(13)) * 13 * 1.45 : 0) +
    (copy.action ? 9 + ACTION_LINE : 0);
  return 2 + 2 * pad.y + Math.max(mark.height, textHeight, railHeight);
}

/** The action's inline-block button (13 px, `6px 14px`, a border) on its line, with the line's descent below it. */
const ACTION_LINE = 13 * 1.5 + 12 + 2 + 5;

/** The bucket a row falls in, as the inbox groups them (`NotificationsInbox.tsx`). */
function bucketOf(created: Date, now: Date): number {
  const startOfToday = new Date(now);
  startOfToday.setHours(0, 0, 0, 0);
  if (created >= startOfToday) return 0;
  if (created.getTime() >= now.getTime() - 7 * 24 * 60 * 60 * 1000) return 1;
  if (created >= new Date(now.getFullYear(), now.getMonth(), 1)) return 2;
  return 3;
}

/** The list part's height under the header: what `NotificationsInbox` renders for this first page. */
function listHeight(page: InboxPage | null, now: Date, w: Width): number {
  if (!page) return 28 + 21; // the read-failed line
  const rows = page.notifications;
  if (rows.length === 0) return 64 + 200 + 8 + lineCount("No notifications yet. Vote on a nomination to get started.", Math.min(384, ROW[w]), font(14)) * 20 + 64;
  const pills = filterRows(w);
  let h = 18 + pills * (13 * 1.5 + 12 + 2) + (pills - 1) * 8;
  const buckets = new Map<number, NotificationRow[]>();
  for (const n of rows) {
    const b = bucketOf(new Date(n.created_at), now);
    buckets.set(b, [...(buckets.get(b) ?? []), n]);
  }
  const ordered = [0, 1, 2, 3].filter((b) => buckets.has(b)).map((b) => buckets.get(b)!);
  ordered.forEach((items, bi) => {
    // A bucket's heading (11 px, `30px 0 8px`); the margin above it swallows the filters' and an unread row's below.
    h += 30 + 16.5 + 8;
    items.forEach((n, i) => {
      h += rowHeight(n, now, w);
      // An unread row's 8 px below it: between rows, and after the last row (the inbox is a `flow-root`); the next
      // bucket's 30 px and "Show older"'s 22 px swallow it.
      if (!n.read && (i < items.length - 1 || (bi === ordered.length - 1 && !page.next_cursor))) h += 8;
    });
  });
  if (page.next_cursor) h += 22 + 13.5 * 1.5 + 18 + 2;
  return h;
}

const px = (n: number) => `${Math.round(n * 10) / 10}px`;

/** The selector the fit's `<style>` sets its variables on: the page's root. */
export const INBOX_FIT_ROOT = "[data-notifications]";
/** Each fit hole's `<style id>`, unique on the page: its rule applies once that `<style>` is in place (`fitRoot`). */
export const INBOX_FIT_ID = "fin";

/** Every answer of the fit hole shows the list's bones (`--nf-v`); without one they keep their box, unseen. */
export const INBOX_FIT_LANDED: SkeletonFitVars = { "--nf-v": "visible" };

/** The fit's variables for one fan's first page (`--nf-l-*`), read at `now`. */
export function inboxFitVars(page: InboxPage | null, now: Date): SkeletonFitVars {
  return { ...INBOX_FIT_LANDED, "--nf-l-m": px(listHeight(page, now, "m")), "--nf-l-d": px(listHeight(page, now, "d")) };
}
