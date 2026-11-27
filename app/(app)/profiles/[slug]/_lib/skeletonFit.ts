import { resolveDisplayTaxonomy } from "@/constants/taxonomyDisplay";
import { lineCount, textWidth, type FitFont } from "@/app/_shared/lib/textFit";
import { hiddenFitVars, sectionFitVars, type SkeletonFitVars } from "@/app/_shared/lib/skeletonFit";
import type { SpeakerSectionCanonicalId } from "@/lib/profile/sections";
import type { ProfilePageModel } from "./pageModel";

/**
 * THE PROFILE'S OWN SKELETON FIT — the values the shared skeleton fit
 * (`app/_shared/lib/skeletonFit.ts`, the mechanism and why) writes for a profile. The frame's
 * static skeletons hold both views (`_components/skeletons.tsx`, `_components/fan/FanSkeletons.tsx`):
 * the speaker's by default, the fan's when the fit says so. Two holes write it
 * (`_components/regions.tsx`): the view, the speaker's section order and the heroes' variable
 * lines from the cached gate (entity); the sections with nothing to render, the podium, pledge
 * and stats lines, and the fan's list lengths from the cached reads (content). A third, per viewer, is the
 * page's `fit` viewer hole (`ownerFitVars`, below). A height that follows a text counts
 * its lines with `textFit` at its box's real width (`TEXT`).
 */

export const PROFILE_FIT_ROOT = "[data-profile-page]";
/** Each fit hole's `<style id>`, unique on the page: its rule applies once that `<style>` is in place (`fitRoot`). */
export const PROFILE_FIT_IDS = { entity: "fre", content: "frc", viewer: "frv" } as const;

/**
 * The text-sized pieces: each one's font and the width of its box at 390 px (`m`) and 1440 px (`d`),
 * measured on the demo build (2026-10-21). Lines come from `lineCount` (`app/_shared/lib/textFit.ts`),
 * never characters per line.
 */
const TEXT = {
  /** The speaker's name (`text-4xl` / `sm:text-5xl` Author bold) in the hero's middle column. */
  speakerName: { m: { face: "author", weight: 700, size: 36 }, d: { face: "author", weight: 700, size: 48 }, width: { m: 358, d: 656 } },
  /** The speaker's bio (`text-sm`, clamped to three lines), `max-w-2xl` in the middle column. */
  speakerBio: { m: { face: "sans", weight: 400, size: 14 }, d: { face: "sans", weight: 400, size: 14 }, width: { m: 358, d: 656 } },
  /** The pledge line (13 px, medium), the hero's full width. */
  pledge: { m: { face: "sans", weight: 500, size: 13 }, d: { face: "sans", weight: 500, size: 13 }, width: { m: 358, d: 1088 } },
  /** The fan's name (`heroTitle`: Author 500, 36 px on a phone, 62 px wide, -0.03em). */
  fanName: { m: { face: "author", weight: 500, size: 36, tracking: -1.08 }, d: { face: "author", weight: 500, size: 62, tracking: -1.86 }, width: { m: 350, d: 1312 } },
  /** The fan's bio (Author, 15 px on a phone, 16 px; `max-width: 54ch`, in the table's own `ch`: 54 × its "0"). */
  fanBio: { m: { face: "author", weight: 400, size: 15 }, d: { face: "author", weight: 400, size: 16 }, width: { m: 350, d: 429 } },
  /** The Swipe section's title on a phone (Author 600, 24 px, -0.02em, in the deck's frame). */
  swipeTitle: { m: { face: "author", weight: 600, size: 24, tracking: -0.48 }, d: { face: "author", weight: 600, size: 34, tracking: -0.68 }, width: { m: 318, d: 1048 } },
  /** The fan activity's empty line (15 px in the padded empty box). */
  fanEmpty: { m: { face: "author", weight: 400, size: 15 }, d: { face: "author", weight: 400, size: 15 }, width: { m: 302, d: 1264 } },
} as const satisfies Record<string, { m: FitFont; d: FitFont; width: { m: number; d: number } }>;

/** Lines `text` takes as the piece `piece`, at a phone's width and at the desktop's. */
function lines(piece: keyof typeof TEXT, text: string): { m: number; d: number } {
  const t = TEXT[piece];
  return { m: lineCount(text, t.width.m, t.m), d: lineCount(text, t.width.d, t.d) };
}

/** Social buttons per row beside the star (32 px in a 176 px column). */
const SOCIALS_PER_ROW = 4;
/** What the speaker hero shows: at most six social buttons, then the star. */
const MAX_SOCIALS = 6;
/** The bio's More / Less toggle shows past this many characters (`SpeakerHero`). */
const BIO_TOGGLE_CHARS = 220;
/** Taxonomy chips: at most six (`TaxonomyChips max`), each about this wide per character plus padding, capped. */
const CHIP = { max: 6, charPx: 6.6, padPx: 24, capPx: 160, gapPx: 6, rowPxM: 350 };

/** Rows the taxonomy chips take on a phone. */
function chipRows(labels: string[]): number {
  let rows = 1;
  let used = 0;
  for (const label of labels.slice(0, CHIP.max)) {
    const w = Math.min(CHIP.capPx, label.length * CHIP.charPx + CHIP.padPx);
    if (used > 0 && used + CHIP.gapPx + w > CHIP.rowPxM) {
      rows += 1;
      used = w;
    } else used += used > 0 ? CHIP.gapPx + w : w;
  }
  return rows;
}

/** The list skeleton's slots, in their default order (`BodySkeleton`, `LIST_SKELETON_IDS`). */
export type ProfileFitSectionId = SpeakerSectionCanonicalId;

/** Entity: the view; the speaker's section order and hero lines; the fan hero's lines. */
export function entityFitVars(
  model: ProfilePageModel,
  input: {
    listIds: readonly ProfileFitSectionId[];
    renderedIds: readonly ProfileFitSectionId[];
    socials: number;
    hosts: boolean;
    swipeTitle?: string;
    /** Nominated at all: without, the podium and the stats line hold no box (the content fit says the same later). */
    nominated?: boolean;
  },
): SkeletonFitVars {
  const { profile } = model;
  if (model.view === "fan") {
    const vars: SkeletonFitVars = { "--sk-d-speaker": "none", "--sk-v-fan": "block" };
    const name = lines("fanName", model.displayName);
    if (name.m !== 1) vars["--sk-fnm"] = name.m;
    if (name.d !== 1) vars["--sk-fnd"] = name.d;
    if (profile.bio) {
      const bio = lines("fanBio", profile.bio);
      vars["--sk-fb"] = "block";
      vars["--sk-fbm"] = bio.m;
      vars["--sk-fbd"] = bio.d;
    }
    if (profile.x_handle || profile.website) vars["--sk-fso"] = "flex";
    return vars;
  }

  const shown = new Map(input.renderedIds.map((id, i) => [id, i]));
  const vars = sectionFitVars(input.listIds, shown);
  // Topics is in the list skeleton but hidden by default (almost always empty): the content fit shows it.
  delete vars["--sk-d-topics"];

  const icons = Math.min(MAX_SOCIALS, input.socials);
  // The skeleton draws the star and six social buttons; the first hidden one hides the rest.
  if (icons < MAX_SOCIALS) vars[`--sk-so${icons + 1}`] = "none";
  const name = lines("speakerName", model.displayName);
  if (name.m !== 1) vars["--sk-nm"] = name.m;
  if (name.d !== 1) vars["--sk-nd"] = name.d;
  if (!input.hosts) vars["--sk-d-hosts"] = "none";
  const chips = resolveDisplayTaxonomy(profile.categories ?? [], profile.tags ?? []).map((chip) => chip.label);
  if (chips.length === 0) vars["--sk-d-chips"] = "none";
  else if (chipRows(chips) > 1) vars["--sk-ch2"] = "flex";
  const bio = profile.bio || "Fans are building the signal for where this speaker should appear next.";
  const bioLines = lines("speakerBio", bio);
  const bioM = Math.min(3, bioLines.m);
  const bioD = Math.min(3, bioLines.d);
  if (bioM !== 3) vars["--sk-bm"] = bioM;
  if (bioD !== 3) vars["--sk-bd"] = bioD;
  if (profile.bio && profile.bio.length > BIO_TOGGLE_CHARS) vars["--sk-more"] = "flex";
  if ((model.xHandle ?? "").toLowerCase() === "saylor") vars["--sk-saylor"] = "block";
  if (input.nominated === false) {
    vars["--sk-d-podium"] = "none";
    vars["--sk-d-stats"] = "none";
  }
  if (input.swipeTitle) {
    const swipe = lines("swipeTitle", input.swipeTitle);
    if (swipe.m > 1) vars["--sk-swl"] = swipe.m - 1;
  }
  return vars;
}

/** The board skeleton's defaults (Saylor's first page): its rows, the rows with both money badges, with one. */
const BOARD_DEFAULT = { rows: 6, badged: 1, oneBadge: 0 };
/** The Frontrunners card and its margin, drawn only for three shows or more. */
const BOARD_FRONTRUNNERS_PX = 314;
/** The board's Show more row and its margin. */
const BOARD_MORE_PX = 54;
/** An empty board's box on a phone, against the formula's (its empty line is shorter there). */
const BOARD_EMPTY_PHONE_PX = -7;
/** Recent Appearances: fixed-height cards, one to a line on a phone, two from 640 px; the skeleton's default is three. */
export const APPEARANCES = { default: 3 };
/** Featured fans: the skeleton's default rows (Saylor's ten). */
const FANS_DEFAULT = 10;
/** Featured Fans' empty state: the body box at 390 and 1440 px. */
const FANS_EMPTY = { m: 169, d: 165 };

/** One Recent Activity card: what its text says (`title` plain, `detail` semibold) and whether it links (an arrow). */
export interface ActivityCardFit {
  title: string;
  detail: string;
  link: boolean;
}

/** Recent Activity's cards (`ActivitySection`): 12 px padding and a border, a 40 px avatar, a 24 px icon, the text, an arrow on a link. */
const CARD = { chrome: 26, avatar: 40, line: 20, date: 20, gap: 12, text: { m: 244, d: 424 }, arrow: 28 };
/** Recent Activity's body box against its cards (a phone stacks them, a desktop pairs them), and the empty state's. */
const ACTIVITY_BOX = { m: -12, d: 7, empty: { m: 146, d: 165 } };
const ACTIVITY_TITLE: FitFont = { face: "sans", weight: 400, size: 14 };
const ACTIVITY_DETAIL: FitFont = { face: "sans", weight: 600, size: 14 };

/** Lines a card's text takes in `width`: the plain title, then the semibold detail, wrapped at spaces. */
function cardLines(card: ActivityCardFit, width: number): number {
  const words = [
    ...card.title.split(/\s+/).filter(Boolean).map((w) => textWidth(w, ACTIVITY_TITLE)),
    ...card.detail.split(/\s+/).filter(Boolean).map((w) => textWidth(w, ACTIVITY_DETAIL)),
  ];
  const space = textWidth(" ", ACTIVITY_TITLE);
  let count = 1;
  let used = 0;
  for (const w of words) {
    if (used > 0 && used + space + w > width) {
      count += 1;
      used = w;
    } else used = used > 0 ? used + space + w : w;
  }
  return count;
}

/** A card's height at a phone's or a desktop's width. */
function cardHeight(card: ActivityCardFit, w: "m" | "d"): number {
  const width = CARD.text[w] - (card.link ? CARD.arrow : 0);
  return CARD.chrome + Math.max(CARD.avatar, cardLines(card, width) * CARD.line + CARD.date);
}

/** Recent Activity's body box at 390 and 1440 px for these cards. */
export function activityBox(cards: readonly ActivityCardFit[]): { m: number; d: number } {
  if (cards.length === 0) return ACTIVITY_BOX.empty;
  const m = cards.reduce((sum, c) => sum + cardHeight(c, "m"), 0) + (cards.length - 1) * CARD.gap + ACTIVITY_BOX.m;
  let d = 0;
  for (let i = 0; i < cards.length; i += 2) d += Math.max(...cards.slice(i, i + 2).map((c) => cardHeight(c, "d")));
  d += (Math.ceil(cards.length / 2) - 1) * CARD.gap + ACTIVITY_BOX.d;
  return { m, d };
}

/** Content, speaker view: the sections with nothing to render, the board's rows, the podium, the
 *  pledge and stats lines, Recent Activity's and Featured Fans' boxes. */
export function speakerContentFitVars(input: {
  empty: readonly ProfileFitSectionId[];
  topics: boolean;
  board: { rows: number; badged: number; oneBadge: number; more: boolean };
  fans: number;
  activity: readonly ActivityCardFit[];
  /** Recent Appearances' cards. */
  appearances: number;
  podium: boolean;
  pledgeLine: string | null;
  statsLine: boolean;
}): SkeletonFitVars {
  const vars = hiddenFitVars(input.empty.filter((id) => id !== "topics"));
  if (input.board.rows !== BOARD_DEFAULT.rows) vars["--sk-nr"] = input.board.rows;
  if (input.board.badged !== BOARD_DEFAULT.badged) vars["--sk-nx"] = input.board.badged;
  if (input.board.oneBadge !== BOARD_DEFAULT.oneBadge) vars["--sk-ny"] = input.board.oneBadge;
  if (input.board.rows < 3) vars["--sk-np"] = `-${BOARD_FRONTRUNNERS_PX}px`;
  if (input.board.rows === 0) vars["--sk-n0"] = `${BOARD_EMPTY_PHONE_PX}px`;
  if (input.board.more) vars["--sk-nl"] = `${BOARD_MORE_PX}px`;
  if (input.fans === 0) {
    vars["--sk-fh"] = `${FANS_EMPTY.m}px`;
    vars["--sk-fhd"] = `${FANS_EMPTY.d}px`;
  } else if (input.fans !== FANS_DEFAULT) vars["--sk-fr"] = input.fans;
  if (!input.empty.includes("activity")) {
    const box = activityBox(input.activity);
    vars["--sk-am"] = `${box.m}px`;
    vars["--sk-ad"] = `${box.d}px`;
  }
  if (input.appearances > 0 && input.appearances !== APPEARANCES.default) {
    vars["--sk-ar"] = input.appearances;
    vars["--sk-ard"] = Math.ceil(input.appearances / 2);
  }
  if (input.topics) vars["--sk-d-topics"] = "block";
  if (!input.podium) vars["--sk-d-podium"] = "none";
  if (input.pledgeLine) {
    vars["--sk-pl"] = "block";
    const pledge = lines("pledge", input.pledgeLine);
    if (pledge.m !== 1) vars["--sk-plm"] = pledge.m;
  }
  if (!input.statsLine) vars["--sk-d-stats"] = "none";
  return vars;
}

/** Rows a favourites quadrant shows before "See all". */
export const FAN_QUADRANT_ROWS = 3;
/** Activity rows on the first page. */
export const FAN_ACTIVITY_ROWS = 10;
export const FAN_QUADRANTS = ["p", "s", "n", "e"] as const;

/** Content, fan view: each quadrant's rows (0 is its empty line), the activity rows, their extra
 *  wrapped lines on a phone, and the Show more row. */
export function fanContentFitVars(input: {
  quadrants: Record<(typeof FAN_QUADRANTS)[number], number>;
  activityRows: number;
  activityExtraLinesM: number;
  /** The activity's empty line, for its wrap on a phone. */
  activityEmpty: string;
  showMore: boolean;
}): SkeletonFitVars {
  const vars: SkeletonFitVars = {};
  for (const q of FAN_QUADRANTS) {
    const rows = Math.min(FAN_QUADRANT_ROWS, input.quadrants[q]);
    if (rows === 0) {
      vars[`--sk-f${q}`] = "none";
      vars[`--sk-f${q}e`] = "block";
    } else if (rows < FAN_QUADRANT_ROWS) vars[`--sk-f${q}${rows + 1}`] = "none";
  }
  const rows = Math.min(FAN_ACTIVITY_ROWS, input.activityRows);
  if (rows === 0) {
    vars["--sk-fa"] = "none";
    vars["--sk-fae"] = "block";
    const empty = lines("fanEmpty", input.activityEmpty);
    if (empty.m !== 1) vars["--sk-fael"] = empty.m;
  } else if (rows < FAN_ACTIVITY_ROWS) vars[`--sk-fa${rows + 1}`] = "none";
  if (input.activityExtraLinesM > 0) vars["--sk-fax"] = input.activityExtraLinesM;
  if (!input.showMore) vars["--sk-fam"] = "none";
  return vars;
}

/**
 * The page's per-viewer fit (page playbook §5, "Per viewer"): its `fit` viewer hole writes these in
 * the page's own response. Every answer shows the parts a signed-in visitor's own version may resize
 * (the fan hero's buttons and stat rail, the fan body's skeleton: hidden until then while the hint
 * says signed in, so nothing painted moves); the fan's own profile adds its owner's parts.
 */
export const VIEWER_FIT_LANDED = { "--sk-vl": "visible" } as const;

/** The class a viewer-fitted part wears: invisible while the hint says signed in, until the fit lands. */
export const VIEWER_GATED = "[html[data-auth=in]_&]:[visibility:var(--sk-vl,hidden)]";

/** The fan hero's buttons on a wide screen (`FanActions`, `.btn`: Author 600, 14.5 px, 22 px padding each
 *  side, a 16 px icon and an 8 px gap), wrapped in the hero's column (1440 px), 10 px apart. */
const BUTTON: { font: FitFont; padPx: number; iconPx: number; gapPx: number; widthPx: number } = {
  font: { face: "author", weight: 600, size: 14.5 },
  padPx: 44,
  iconPx: 24,
  gapPx: 10,
  widthPx: 1312,
};
/** On a phone the owner's three buttons are always two rows: the first on its own, the pair under it (`.actions`). */
const OWNER_PHONE_ROWS = 2;

/** Rows a centred, wrapping row of buttons takes in `width`. */
function buttonRows(buttons: readonly { label: string; icon: boolean }[], width: number): number {
  let rows = 1;
  let used = 0;
  for (const b of buttons) {
    const w = textWidth(b.label, BUTTON.font) + BUTTON.padPx + (b.icon ? BUTTON.iconPx : 0);
    if (used > 0 && used + BUTTON.gapPx + w > width) {
      rows += 1;
      used = w;
    } else used = used > 0 ? used + BUTTON.gapPx + w : w;
  }
  return rows;
}

/** The owner's fan view: their hero buttons' rows (the box `.actions` holds for them), the favorites
 *  prompt, the owner-only parts of the body (`--sk-ow` inline, `--sk-owb` block; `--sk-ov: none`
 *  hides the visitor's copy) and the activity's empty line in their words. */
export function ownerFitVars(input: { pledgingUi: boolean; prompt: boolean; activityEmpty: string }): SkeletonFitVars {
  const buttons = [
    { label: input.pledgingUi ? "View my pledges" : "Vote now", icon: false },
    { label: "Share", icon: true },
    { label: "Settings", icon: true },
  ];
  const vars: SkeletonFitVars = { ...VIEWER_FIT_LANDED, "--sk-ow": "inline-flex", "--sk-owb": "block", "--sk-ov": "none" };
  const rows = { m: OWNER_PHONE_ROWS, d: buttonRows(buttons, BUTTON.widthPx) };
  if (rows.m !== 1) vars["--sk-oar"] = rows.m;
  if (rows.d !== 1) vars["--sk-oard"] = rows.d;
  if (input.prompt) vars["--sk-op"] = "block";
  vars["--sk-ofael"] = lines("fanEmpty", input.activityEmpty).m;
  return vars;
}
