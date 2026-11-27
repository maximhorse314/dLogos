import { lineCount, textWidth, type FitFont } from "@/app/_shared/lib/textFit";
import type { SkeletonFitVars } from "@/app/_shared/lib/skeletonFit";
import { PANEL_INVOLVEMENT, type PodcastEvent } from "@/constants/podcastEvents";

/**
 * THE EVENT PAGES' SKELETON FIT (docs/playbooks/page.md §5): each part's height for one event, from
 * the event alone (`constants/podcastEvents.ts`; no read), at a phone (the 358 px column at 390) and
 * from `sm` (the 624 px column of `max-w-2xl`, the responses' 720 px of `max-w-3xl`). Text heights
 * count their lines with `textFit` at the box's real width; the fixed parts were measured on the demo
 * build at 390 and 1440 (docs/routes/events.md, "Skeleton fit"). The skeletons read the variables
 * with the live panel's values as defaults; `EventFit` (`eventRoutes.tsx`) writes them.
 */

type Width = "m" | "d";
const COLUMN = { m: 358, d: 624 } as const;
const RESPONSES_COLUMN = { m: 358, d: 720 } as const;
const sans = (size: number, weight = 400): FitFont => ({ face: "sans", weight, size });
const author = (size: number): FitFont => ({ face: "author", weight: 500, size });

/** The header: the art beside the kicker, the title (`leading-tight`) and the when-line (a line each for the date and the place). */
function header(event: PodcastEvent, w: Width): number {
  const art = w === "m" ? 80 : 112;
  const width = COLUMN[w] - art - (w === "m" ? 16 : 20);
  const title = lineCount(event.title, width, author(w === "m" ? 26 : 34)) * (w === "m" ? 32.5 : 42.5);
  const when = sans(15);
  const whenLines = lineCount(`${event.date}${event.time ? `, ${event.time}` : ""}`, width, when) + (event.where ? lineCount(event.where, width, when) : 0);
  return Math.max(art, 21 + 4 + title + 6 + whenLines * 22.5);
}

/** The on-stage card: one column on a phone, two from `sm`; a row is its tallest person (a 48 px avatar, or name + role). */
function stage(event: PodcastEvent, w: Width): number {
  const columns = w === "m" ? 1 : 2;
  const cell = w === "m" ? 358 - 2 - 32 : (624 - 2 - 40 - 24) / 2;
  const text = cell - 48 - 12;
  const person = (p: PodcastEvent["onStage"][number]) => Math.max(48, lineCount(p.name, text, sans(15, 500)) * 20.625 + lineCount(p.role, text, sans(13)) * 17.875);
  const rows: number[] = [];
  event.onStage.forEach((p, i) => {
    const row = Math.floor(i / columns);
    rows[row] = Math.max(rows[row] ?? 0, person(p));
  });
  return rows.reduce((a, b) => a + b, 0) + (rows.length - 1) * 16 + 32 + 2;
}

/** A wrapping row of chips (`px-3.5 py-1.5`, 14 px text, `gap-2`): 35 px a row, 8 between. */
function chips(labels: readonly string[], width: number): number {
  let rows = 1;
  let used = 0;
  for (const label of labels) {
    const chip = textWidth(label, sans(14)) + 28 + 2;
    if (used > 0 && used + 8 + chip > width) {
      rows += 1;
      used = chip;
    } else used += (used > 0 ? 8 : 0) + chip;
  }
  return rows * 35 + (rows - 1) * 8;
}

/** The form: the question (its heading, the box, the targets' chips), about you, work with the show, submit; `gap-6`. */
function form(event: PodcastEvent, w: Width): number {
  const width = COLUMN[w];
  const legend = (text: string, room: number) => lineCount(text, room, author(19)) * 28.5;
  const ask = legend(event.askHeading, width) + 141 + chips(event.questionTargets.map((t) => t.chip ?? t.value), width);
  const about = w === "m" ? 271 : 187.5;
  const work = Math.max(50, legend(`Work with ${event.showName}`, width - 50 - 12)) + 143 + chips(PANEL_INVOLVEMENT.map((o) => o.label), width);
  return ask + about + work + 79.5 + 3 * 24;
}

/** The responses' heading: the event's title (14 px, medium), "Responses", the form's link. */
function responsesHead(event: PodcastEvent, w: Width): number {
  return lineCount(event.title, RESPONSES_COLUMN[w], sans(14, 500)) * 21 + 64;
}

const px = (n: number) => `${Math.round(n * 10) / 10}px`;

/** The variables for one event's pages (the form's and the responses'). */
export function eventFitVars(event: PodcastEvent): SkeletonFitVars {
  const vars: SkeletonFitVars = {};
  for (const w of ["m", "d"] as const) {
    vars[`--ev-hd-${w}`] = px(header(event, w));
    vars[`--ev-st-${w}`] = px(stage(event, w));
    vars[`--ev-fm-${w}`] = px(form(event, w));
    vars[`--ev-rh-${w}`] = px(responsesHead(event, w));
  }
  return vars;
}

/** The selector the fit's `<style>` sets the variables on: every event page's root and its skeleton's. */
export const EVENT_FIT_ROOT = "[data-event-page]";
/** Each fit hole's `<style id>`, unique on the page: its rule applies once that `<style>` is in place (`fitRoot`). */
export const EVENT_FIT_ID = "fev";
/** The responses body's own fit (`EventResponsesBody`, in the same chunk as the body). */
export const EVENT_RESPONSES_FIT_ID = "fer";
