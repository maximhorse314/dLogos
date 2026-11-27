import { lineCount, type FitFont } from "@/app/_shared/lib/textFit";
import { buildNextActions, GREETINGS } from "../_components/dashboard/lib/fanLogic";
import type { Campaign, Suggestion, WatchEpisode } from "../_components/dashboard/lib/types";

/**
 * THE DASHBOARD'S SKELETON FIT (docs/playbooks/page.md §5, "Per viewer"; docs/routes/home.md "Skeleton
 * fit"). The skeletons (`_components/dashboard/skeletons.tsx`) are the regions' own markup with bones,
 * so every fixed part already has its final box at every width. What follows the fan's data is set here,
 * as one `<style>` each region's answer streams beside its content (`HomeFitStyle`):
 *
 * - the variant: the board, or the onboarding state for a fan with nothing backed;
 * - how many rows and cards each list shows (rules hiding the skeleton's spare ones);
 * - the lines a text wraps to (`textFit` line counts at the reference widths, 1440 and 390 px, measured
 *   on the demo build): the greeting's name; on a phone, a next action's and an episode's label (one line
 *   from 640 px up); a card's name and show line.
 *
 * The updates panel needs none: it is its own boundary, a fixed frame (`UPDATE_ROWS` one-line rows).
 *
 * A region's answer carries its own fit, so a reader whose reveals are held still sees skeletons of the
 * final size. Nothing painted is resized: what the fit sizes (the greeting's lines and everything below
 * them, and the band) is not shown until the board's fit lands (`--hb-fit`); the masthead's frame is.
 */

/** The fit's rules live on the page root (`FanDashboard`'s `data-home`). */
export const HOME_FIT_ROOT = "[data-home]";

/** How many of each list the skeletons render (each list's own cap). */
export const HOME_SKELETON_ROWS = { actions: 4, cards: 12, episodes: 24, band: 4 } as const;

/** The skeleton classes the fit's rules name (`skeletons.module.css`), passed in so this module stays CSS-free. */
export interface HomeSkeletonClasses {
  act: string;
  card: string;
  ep: string;
}

type Breakpoint = "d" | "m";

/**
 * The boxes a text wraps in at the reference widths (px), from the layout's own numbers: the page's
 * column (1100 max, 24 px gutters), the panels' and rows' paddings, the leading mark, the gaps, the
 * arrow and the dismiss button. Checked against the demo build (`check:skeletons`, docs/routes/home.md).
 */
export const FIT_WIDTH = {
  /** The greeting beside the stat grid (1440), or above it (390). */
  title: { d: 660, m: 342 },
  /** A next action's label on a phone: 342 − list 32 − dismiss 40 − link 16 − chip 64 − gaps 32 − arrow 18. */
  actionLabel: 140,
  /** An episode's title on a phone: 342 − list 24 − link 16 − mark 44 − gaps 28. */
  episodeLabel: 230,
  /** A board card's text: four tracks of 252.5 px less 36 px padding (1440); a phone's 82vw rail card less 32. */
  boardCard: { d: 216, m: 287 },
  /** A suggestion card's text: 280 px less 36 (1440); 300 px less 32 (390). */
  bandCard: { d: 244, m: 268 },
};

const author = (weight: number, size: number, tracking = 0): FitFont => ({ face: "author", weight, size, tracking });

/** The fonts those texts are set in (fanHome.module.css, nominationCard.module.css). */
const FONT = {
  title: { d: author(550, 40, -0.8), m: author(550, 28, -0.56) },
  actionLabel: author(600, 15),
  rowLabel: author(600, 14),
  cardName: author(550, 17),
  cardShow: author(400, 13.5),
};

type Vars = Record<string, string | number>;

/** The fit as CSS: the variables on the root, then the rules. */
export function homeFitCss({ vars, rules }: { vars: Vars; rules: string[] }): string {
  const body = Object.entries(vars)
    .map(([name, value]) => `${name}:${value}`)
    .join(";");
  return (body ? `${HOME_FIT_ROOT}{${body}}` : "") + rules.join("");
}

/** The fit's size as the page sends it (pinned under 500 B for the busiest fan in a test). */
export const fitBytes = (css: string) => new TextEncoder().encode(`<style>${css}</style>`).length;

/**
 * How many of each list the skeletons show without a fit: the reference fan's (`skeletons.module.css`
 * hides the rest). Keep the two in step.
 */
export const HOME_SKELETON_DEFAULTS = { actions: 2, cards: 2, episodes: 1 } as const;

/** Shows a list's first `count` skeleton rows where that differs from the default (`display` is the row's own). */
function showCount(cls: string, count: number, shownByDefault: number, display: string): string[] {
  if (count > shownByDefault) return [`${HOME_FIT_ROOT} .${cls}:nth-child(-n+${count}){display:${display}}`];
  if (count < shownByDefault) return [`${HOME_FIT_ROOT} .${cls}:nth-child(n+${count + 1}){display:none}`];
  return [];
}

/** A variable only where it differs from the skeleton's default of one line. */
function lines(vars: Vars, name: string, n: number) {
  if (n !== 1) vars[name] = n;
}

/** A card's name and show line, at both reference widths: `--<p><i>{n,s}{d,m}` where they wrap past one line. */
function cardLines(vars: Vars, prefix: string, index: number, card: { guestName: string; podcastName: string }, width: Record<Breakpoint, number>) {
  for (const bp of ["d", "m"] as const) {
    lines(vars, `--${prefix}${index}n${bp}`, lineCount(card.guestName, width[bp], FONT.cardName));
    lines(vars, `--${prefix}${index}s${bp}`, lineCount(`on ${card.podcastName}`, width[bp], FONT.cardShow));
  }
}

export interface BoardFitInput {
  firstName: string;
  campaigns: Campaign[];
  episodes: WatchEpisode[];
  empty: boolean;
  pledgingUi: boolean;
}

/**
 * The board's fit: the variant, the next actions (as the island first draws them: `buildNextActions`
 * before any dismissal or the fan's pledges), the cards (the first page of 12, and the load-more row past
 * it) and the episodes. Shows the fitted skeletons (`--hb-fit`).
 */
export function boardFit(input: BoardFitInput, cls: HomeSkeletonClasses): { vars: Vars; rules: string[] } {
  const vars: Vars = { "--hb-fit": "visible" };
  const rules: string[] = [];
  // The masthead keeps every greeting in one cell (the island swaps them after hydration): its longest.
  const titleLines = (bp: Breakpoint) => Math.max(...GREETINGS.map((g) => lineCount(`${g}, ${input.firstName}.`, FIT_WIDTH.title[bp], FONT.title[bp])));
  lines(vars, "--hb-td", titleLines("d"));
  lines(vars, "--hb-tm", titleLines("m"));
  if (input.empty) {
    Object.assign(vars, { "--hb-full": "none", "--hb-empty": "flex", "--hb-stats": "none" });
    return { vars, rules };
  }

  const actions = buildNextActions(input.campaigns, input.episodes, input.pledgingUi);
  rules.push(...showCount(cls.act, actions.length, HOME_SKELETON_DEFAULTS.actions, "flex"));
  actions.forEach((a, i) => lines(vars, `--a${i + 1}`, lineCount(a.label, FIT_WIDTH.actionLabel, FONT.actionLabel)));

  const shown = input.campaigns.slice(0, HOME_SKELETON_ROWS.cards);
  rules.push(...showCount(cls.card, shown.length, HOME_SKELETON_DEFAULTS.cards, "flex"));
  shown.forEach((c, i) => cardLines(vars, "c", i + 1, c, FIT_WIDTH.boardCard));
  if (input.campaigns.length > HOME_SKELETON_ROWS.cards) vars["--hb-more"] = "flex";

  if (input.episodes.length > 0) {
    vars["--hb-ep"] = "block";
    rules.push(...showCount(cls.ep, Math.min(input.episodes.length, HOME_SKELETON_ROWS.episodes), HOME_SKELETON_DEFAULTS.episodes, "flex"));
    input.episodes.forEach((e, i) => lines(vars, `--e${i + 1}`, lineCount(e.title, FIT_WIDTH.episodeLabel, FONT.rowLabel)));
  }
  return { vars, rules };
}

/**
 * The band's fit: hidden without suggestions; else the tallest card's lines (one row of cards, each as
 * tall as the tallest) and whether any card leads with a figure (a weak count reads as a label, a line
 * shorter).
 */
export function bandFit(suggestions: readonly Suggestion[]): { vars: Vars; rules: string[] } {
  if (suggestions.length === 0) return { vars: { "--hb-bd": "none" }, rules: [] };
  const vars: Vars = {};
  for (const bp of ["d", "m"] as const) {
    lines(vars, `--bn${bp}`, Math.max(...suggestions.map((s) => lineCount(s.guestName, FIT_WIDTH.bandCard[bp], FONT.cardName))));
    lines(vars, `--bs${bp}`, Math.max(...suggestions.map((s) => lineCount(`on ${s.podcastName}`, FIT_WIDTH.bandCard[bp], FONT.cardShow))));
  }
  return { vars, rules: [] };
}
