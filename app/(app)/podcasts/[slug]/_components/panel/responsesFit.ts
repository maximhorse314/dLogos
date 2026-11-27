import { lineCount, textWidth, type FitFont } from "@/app/_shared/lib/textFit";
import type { SkeletonFitVars } from "@/app/_shared/lib/skeletonFit";
import { PANEL_INVOLVEMENT } from "@/constants/podcastEvents";
import type { PanelFormResponse } from "@/services/podcasts/types";

/**
 * THE RESPONSES BODY'S FIT (docs/playbooks/page.md §5, "Per viewer"; docs/routes/events.md): the height of
 * what the viewer hole answers (the sign-in box, the no-access box, the failed line, or the host's list), at
 * a phone (the 358 px column at 390) and from `sm` (the 720 px of `max-w-3xl`), streamed as a `<style>` beside
 * the body, in the same chunk, so the list's skeleton has the answer's size wherever it is measured. Text
 * heights count their lines with `textFit` at the box's real width; the fixed parts are the markup's own
 * (`EventResponsesBody.tsx`). The skeleton reads `--ev-rb-m` / `--ev-rb-d`, its own 572 px by default.
 */

type Width = "m" | "d";
const COLUMN = { m: 358, d: 720 } as const;
const sans = (size: number, weight = 400): FitFont => ({ face: "sans", weight, size });
/** `text-[14px]` keeps the body's 1.5 line height; `text-[15px]` too. */
const LINE = { 13: 19.5, 14: 21, 15: 22.5 } as const;

/** The list's dates, as the cards print them (the show's time zone). */
export const RESPONSE_TIME = new Intl.DateTimeFormat("en-US", {
  timeZone: "America/Los_Angeles",
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

export const INVOLVEMENT_LABEL = new Map<string, string>(PANEL_INVOLVEMENT.map((o) => [o.id, o.label]));

export type ResponsesBodyShape =
  | { kind: "denied"; showName: string; podcastName: string; viewerEmail: string | null }
  | { kind: "error"; message: string }
  | { kind: "ok"; rows: PanelFormResponse[]; view: "all" | "questions" };

/** Rows of wrapping inline items (`flex-wrap`, `gap-x`, `gap-y`): a wider item than the row wraps inside its own line box. */
function rowsOf(items: Array<{ width: number; lines: number }>, room: number, gap: number): number {
  let rows = 0;
  let used = 0;
  for (const item of items) {
    if (item.width > room) {
      // Wider than the row: a row of its own, wrapped inside its box; the next item starts a new row.
      rows += item.lines;
      used = room;
    } else if (used > 0 && used + gap + item.width <= room) used += gap + item.width;
    else {
      rows += 1;
      used = item.width;
    }
  }
  return Math.max(1, rows);
}

function card(r: PanelFormResponse, showContact: boolean, w: Width): number {
  const pad = w === "m" ? 16 : 20;
  const room = COLUMN[w] - 2 - 2 * pad;
  let h = 2 + 2 * pad;
  if (r.question) {
    const size = w === "m" ? 18 : 20;
    h += lineCount(r.question, room, sans(size, 500)) * size * 1.375;
    if (r.questionFor) h += 4 + lineCount(`For ${r.questionFor}`, room, sans(14)) * LINE[14];
  }
  const meta = [
    { text: r.name, font: sans(14, 500) },
    ...(r.occupation ? [{ text: `· ${r.occupation}`, font: sans(14) }] : []),
    ...(showContact ? [{ text: r.email, font: sans(14) }] : []),
    { text: `· ${RESPONSE_TIME.format(new Date(r.createdAt))}`, font: sans(14) },
  ].map(({ text, font }) => ({ width: textWidth(text, font), lines: lineCount(text, room, font) }));
  const metaRows = rowsOf(meta, room, 8);
  h += (r.question ? 12 : 0) + metaRows * LINE[14] + (metaRows - 1) * 4;
  if (showContact && r.involvement.length > 0) {
    const chips = r.involvement.map((id) => ({ width: textWidth(INVOLVEMENT_LABEL.get(id) ?? id, sans(13)) + 20, lines: 1 }));
    const chipRows = rowsOf(chips, room, 6);
    h += 8 + chipRows * (LINE[13] + 4) + (chipRows - 1) * 6;
  }
  if (showContact && r.context) h += 8 + lineCount(r.context, room, sans(15)) * LINE[15];
  return h;
}

function body(shape: ResponsesBodyShape, w: Width): number {
  const col = COLUMN[w];
  if (shape.kind === "error") return lineCount(shape.message, col, sans(15)) * LINE[15];
  if (shape.kind === "denied") {
    const room = col - 2 - 48;
    const title = lineCount(`This page is for the ${shape.showName} team`, room, { face: "author", weight: 500, size: 20 }) * 30;
    const copy = shape.viewerEmail
      ? `${shape.viewerEmail} doesn't have access to this show. Ask the dLogos team to add your email as a manager of ${shape.podcastName}.`
      : "Sign in with the email the dLogos team added for your show.";
    return 2 + 48 + title + 8 + lineCount(copy, room, sans(15)) * LINE[15] + (shape.viewerEmail ? 0 : 16 + 48);
  }
  const all = shape.rows;
  const questions = all.filter((r) => r.question);
  const sponsors = all.filter((r) => r.involvement.includes("sponsor")).length;
  const guests = all.filter((r) => r.involvement.includes("guest")).length;
  const count = `${all.length} ${all.length === 1 ? "response" : "responses"} · ${questions.length} ${questions.length === 1 ? "question" : "questions"} · ${sponsors} want to sponsor · ${guests} want to be a guest · refreshes every 10 seconds`;
  const tab = (label: string) => ({ width: textWidth(label, sans(14)) + 34, lines: 1 });
  const controls = [tab(`Questions (${questions.length})`), tab(`Everyone (${all.length})`)];
  // The tabs are one flex item (a `nav`, gap-2 inside); the CSV button beside them in the "all" view.
  const nav = { width: controls[0].width + 8 + controls[1].width, lines: 1 };
  const toolbar = rowsOf(shape.view === "all" && all.length > 0 ? [nav, { width: textWidth("Download CSV", sans(14)) + 14 + 6 + 34, lines: 1 }] : [nav], col, 8);
  const shown = shape.view === "questions" ? questions : all;
  const cards = shown.reduce((sum, r) => sum + card(r, shape.view === "all", w), 0) + Math.max(0, shown.length - 1) * 12;
  const empty = shown.length === 0 ? 24 + LINE[15] : 0;
  return lineCount(count, col, sans(14)) * LINE[14] + 16 + toolbar * 35 + (toolbar - 1) * 8 + 20 + cards + empty;
}

const px = (n: number) => `${Math.round(n * 10) / 10}px`;

/** The variables for one answer of the responses hole. */
export function responsesBodyFitVars(shape: ResponsesBodyShape): SkeletonFitVars {
  return { "--ev-rb-m": px(body(shape, "m")), "--ev-rb-d": px(body(shape, "d")) };
}
