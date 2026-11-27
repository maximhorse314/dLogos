/**
 * Canvas Share candidates — every string a candidate card prints, decided away
 * from the canvas so it can be pinned without one (`__tests__/copy.test.ts`).
 *
 * Register: docs/german-copy.md. Numerals with units, one term per concept
 * ("votes", never "signatures" or "supporters" on a card; "shows", never
 * "podcasts" as a count noun; "guests nominated" for a show's board), no em
 * dashes, no exclamation marks, and nothing that names a figure it was not
 * given: every builder returns a shorter line when a count is null.
 */

import type {
  CardCta,
  NominationCardData,
  NominationJourneyData,
  NominationPair,
  PodcastCardData,
  SpeakerBoardStanding,
  SpeakerCardData,
  SpeakerMomentumData,
} from "./types";
import type { CtaAlign, CtaStyle } from "./palette";

/** The vote ladder milestone cards read (constants/milestone_registry VOTE_LADDER on develop). */
export const VOTE_LADDER: readonly number[] = [5, 10, 15, 20, 30, 40, 50, 75, 100, 150, 200, 300, 500, 1000, 2500, 5000, 10000];

export function formatCount(n: number): string {
  return Math.round(n).toLocaleString("en-US");
}

/**
 * A count compacted to fit a small chip: full formatCount below 10,000
 * ("9,999"), "12.3k" to 99,999, "123k" to 999,999, then "1.2M". Chips only —
 * a hero numeral always states the full figure.
 */
export function compactCount(n: number): string {
  const v = Math.round(n);
  if (v < 10_000) return formatCount(v);
  if (v < 100_000) return `${Math.floor(v / 100) / 10}k`;
  if (v < 1_000_000) return `${Math.floor(v / 1000)}k`;
  return `${Math.floor(v / 100_000) / 10}M`;
}

/**
 * The hex stack's "+N" overflow chip: the SAME number format as the hero count
 * ("+1,036", never "+1036" — two number formats on one card is the register's
 * own rule-4 violation), compacted past six glyphs so "+12,341" cannot clip
 * the hex core ("+12.3k"). The caller passes hero − shown hexes.
 */
export function hexChipLabel(overflow: number): string {
  const full = `+${formatCount(overflow)}`;
  return full.length > 6 ? `+${compactCount(overflow)}` : full;
}

/**
 * The ONE plural rule every card string goes through: the unit word for `n`
 * ("vote" / "votes"). Draws that set a numeral over its unit read this; nothing
 * inlines `n === 1 ? ... : ...` anywhere else.
 */
export function pluralWord(n: number, singular: string, pluralForm?: string): string {
  return n === 1 ? singular : (pluralForm ?? `${singular}s`);
}

/** "1 vote" / "333 votes": the numeral and its unit, through `pluralWord`. */
export function plural(n: number, singular: string, pluralForm?: string): string {
  return `${formatCount(n)} ${pluralWord(n, singular, pluralForm)}`;
}

/** The largest ladder value at or below `count`, or null below the first rung. */
export function crossedMilestone(count: number, ladder: readonly number[] = VOTE_LADDER): number | null {
  let crossed: number | null = null;
  for (const v of ladder) if (v <= count) crossed = v;
  return crossed;
}

/** The first ladder value strictly above `count`, or null when the ladder is exhausted. */
export function nextMilestone(count: number, ladder: readonly number[] = VOTE_LADDER): number | null {
  for (const v of ladder) if (v > count) return v;
  return null;
}

/**
 * Initials come from the REGISTER's rule (`lib/explore/exploreLogic`:
 * strip a leading "The", first two words, code-point safe), re-exported so a show
 * carries the same letters on its card as on /explore. One rule, one source.
 */
export { initialsOf } from "@/lib/explore/exploreLogic";

/**
 * Below this a count is not a hero numeral: the nomination default draws no
 * numeral (it is then the launch card) and the momentum card is not offered.
 * One floor for "too small to be a big number".
 */
export const SMALL_COUNT_FLOOR = 10;

/** The count a hero numeral may show, or null when it is unknown or below the floor. */
export function heroCount(votes: number | null): number | null {
  return votes !== null && votes >= SMALL_COUNT_FLOOR ? votes : null;
}

/** "in the last 7 days": always the rolling window, never "this week" (ambiguous). */
export function windowLabel(days: number): string {
  return `in the last ${plural(days, "day")}`;
}

// ─── Headlines: segments the draw paints in the ink each tone names ──────────

/**
 * A tone names WHAT the segment is, not a colour: the palette decides how a
 * person's name or a show's name is inked per theme (light names are --ink and
 * the ring carries the gold; dark names are gold ink).
 */
export type SegmentTone = "ink" | "person" | "show" | "muted" | "money" | "cause";

export interface CopySegment {
  text: string;
  tone: SegmentTone;
}

/** "Get {guest} on {podcast}": no terminal punctuation (an imperative). */
export function nominationHeadline(d: Pick<NominationCardData, "guest" | "podcast">): CopySegment[] {
  return [
    { text: "Get ", tone: "ink" },
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "ink" },
    { text: d.podcast.name, tone: "show" },
  ];
}

/**
 * The tone variants' headlines (gc / gt / gr / gh beside gd): the legacy tone
 * generators' wording brought up to the register — no shouting, no exclamation
 * marks, no terminal punctuation on a statement.
 *
 *   casual     "GET X ON Y" (the fan's own ask)          → "Who else wants {guest} on {podcast}?"
 *   thoughtful "THE CONVERSATION THAT NEEDS TO HAPPEN"   → "The conversation that needs to happen: ..."
 *   rally      "FANS ARE DEMANDING THIS"                 → "The fans are speaking: {guest} on {podcast}"
 *   hype       "MAKE IT HAPPEN"                          → "Make {guest} on {podcast} happen"
 *
 * Casual, rally and hype follow the 2026-10 share card designs (casual and hype
 * from the spin who-else / make-it-happen cards, the only ones the designer gave).
 *
 * The rally line carries NO numeral: the card's hero count already states the
 * figure, and the same number twice on one card is the register's own rule.
 * An admin `customTitle` replaces the DEFAULT headline only — the tones are a
 * fan choosing words for their own post, exactly the legacy precedence
 * (`buildDefaultTitleSegments` was read only by the default draw).
 */
export function nominationToneHeadline(
  d: Pick<NominationCardData, "guest" | "podcast" | "tone" | "customTitle">
): CopySegment[] {
  const tone = d.tone ?? "default";
  const title = d.customTitle?.trim();
  if (title && tone === "default") return [{ text: title, tone: "ink" }];
  const guest: CopySegment = { text: d.guest.name, tone: "person" };
  const on: CopySegment = { text: " on ", tone: "ink" };
  const show: CopySegment = { text: d.podcast.name, tone: "show" };
  switch (tone) {
    case "casual":
      return [{ text: "Who else wants ", tone: "ink" }, guest, on, show, { text: "?", tone: "ink" }];
    case "thoughtful":
      return [{ text: "The conversation that needs to happen: ", tone: "ink" }, guest, on, show];
    case "rally":
      return [{ text: "The fans are speaking: ", tone: "ink" }, guest, on, show];
    case "hype":
      return [{ text: "Make ", tone: "ink" }, guest, on, show, { text: " happen", tone: "ink" }];
    default:
      return nominationHeadline(d);
  }
}

/** The milestone card's second line: "votes for {guest} on {podcast}" ("vote for" at 1). */
export function milestoneLine(d: Pick<NominationCardData, "guest" | "podcast" | "votes">): CopySegment[] {
  return [
    { text: `${pluralWord(d.votes ?? 0, "vote")} for `, tone: "ink" },
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "ink" },
    { text: d.podcast.name, tone: "show" },
  ];
}

/**
 * The gold chip on a milestone card. Exactly AT a rung it is the label
 * "Milestone"; past one it is the fact "Past 300 votes" (a count off the rung
 * is not a milestone, and a mood label over it is the register-rule-2 class
 * "Momentum" was cut for). Never equal to the hero numeral: at the rung the
 * chip carries no figure, off it the rung is strictly below the count.
 * Null below the first rung.
 */
export function milestoneChip(votes: number | null): string | null {
  if (votes === null) return null;
  const crossed = crossedMilestone(votes);
  if (crossed === null) return null;
  return votes === crossed ? "Milestone" : `Past ${plural(crossed, "vote")}`;
}

/** "Next: 500 votes" beside the chip, or null once the ladder is exhausted. */
export function nextRungLine(votes: number | null): string | null {
  if (votes === null) return null;
  const next = nextMilestone(votes);
  return next === null ? null : `Next: ${plural(next, "vote")}`;
}

/** "Who do you want on {podcast}?": a real ask, addressed to the reader. */
export function podcastHeadline(d: Pick<PodcastCardData, "podcast">): CopySegment[] {
  return [
    { text: "Who do you want on ", tone: "ink" },
    { text: d.podcast.name, tone: "show" },
    { text: "?", tone: "ink" },
  ];
}

export const EMPTY_BOARD = "No guests nominated yet.";
export const NO_OPEN_NOMINATIONS = "No open nominations yet.";

/**
 * "218 guests nominated · 3,107 votes", dropping any part that is unknown. An
 * EMPTY board (0 guests) says only "No guests nominated yet." — two zeros on a
 * share card is a claim about a show nobody asked for.
 */
export function podcastFacts(d: Pick<PodcastCardData, "nominationsCount" | "votesTotal">): string | null {
  if (d.nominationsCount === 0) return EMPTY_BOARD;
  const parts: string[] = [];
  if (d.nominationsCount !== null) parts.push(`${plural(d.nominationsCount, "guest")} nominated`);
  if (d.votesTotal !== null) parts.push(plural(d.votesTotal, "vote"));
  return parts.length ? parts.join(" · ") : null;
}

/** The leaderboard's title pair. */
export function leaderboardTitle(): string {
  return "Most requested guests";
}

/**
 * The line beside a top-3 row: the leader's NAME and the fact as two parts, so a
 * draw can ellipsize the name and never the fact ("… leads with 1,186 votes").
 * "leads with" needs someone to lead: with one entry it is "{name} · N votes";
 * with none, null.
 */
export function leaderLine(top: Array<{ name: string; votes: number }>): { name: string; tail: string } | null {
  if (top.length === 0) return null;
  const lead = top[0];
  return { name: lead.name, tail: top.length >= 2 ? ` leads with ${plural(lead.votes, "vote")}` : ` · ${plural(lead.votes, "vote")}` };
}

/**
 * "Fans want {speaker} on 7 shows" when the count is known and above one;
 * "Fans want {speaker} on {show}" when there is exactly one show WITH a row to
 * name it (a count of one is a name, not a number — so a showsCount of 1 with
 * no row falls to the question, never "on 1 show"); "Where do fans want
 * {speaker}?" otherwise, which is the page's own question and claims nothing
 * about a count we do not have.
 * No terminal period: the only headline that ends in punctuation is a question.
 */
export function speakerHeadline(d: Pick<SpeakerCardData, "speaker" | "showsCount" | "topShows">): CopySegment[] {
  if (d.showsCount === 1 && d.topShows.length >= 1) {
    return [
      { text: "Fans want ", tone: "ink" },
      { text: d.speaker.name, tone: "person" },
      { text: " on ", tone: "ink" },
      { text: d.topShows[0].show.name, tone: "show" },
    ];
  }
  if (d.showsCount !== null && d.showsCount > 1) {
    return [
      { text: "Fans want ", tone: "ink" },
      { text: d.speaker.name, tone: "person" },
      // The count and its unit stay on one line (NBSP is deliberate, g108).
      { text: ` on ${plural(d.showsCount, "show").replace(" ", "\u00A0")}`, tone: "ink" },
    ];
  }
  return [
    { text: "Where do fans want ", tone: "ink" },
    { text: d.speaker.name, tone: "person" },
    { text: "?", tone: "ink" },
  ];
}

/**
 * "403 votes": the headline already carries the show count, so the facts line
 * never repeats it ("across 7 shows" was the same number twice). The same zero
 * rule as `podcastFacts`: a speaker with no open nominations gets the
 * NO_OPEN_NOMINATIONS line, never "0 votes" (a zero on a share card is a
 * claim about a person nobody asked for).
 */
export function speakerFacts(d: Pick<SpeakerCardData, "showsCount" | "votesTotal">): string | null {
  if (d.showsCount === 0) return NO_OPEN_NOMINATIONS;
  if (d.votesTotal === null || d.votesTotal === 0) return null;
  return plural(d.votesTotal, "vote");
}

/** The momentum hero: "+1,208" (a delta, so it carries the sign), or null. */
export function momentumHero(d: Pick<SpeakerMomentumData, "votesInWindow">): string | null {
  return d.votesInWindow === null ? null : `+${formatCount(d.votesInWindow)}`;
}

/** "votes in the last 90 days" (the unit line under the hero). */
export function momentumUnit(d: Pick<SpeakerMomentumData, "windowDays">): string {
  return `votes ${windowLabel(d.windowDays)}`;
}

/** "for {speaker}", then the footnote "1,275 votes all time across 7 shows". */
export function momentumFor(d: Pick<SpeakerMomentumData, "speaker">): CopySegment[] {
  return [
    { text: "for ", tone: "ink" },
    { text: d.speaker.name, tone: "person" },
  ];
}

/**
 * A window with ONE show is not a chart: "67 votes on {show}" beside the plate,
 * no bar. The show name is its own segment so a draw ellipsizes it, never the count.
 */
export function momentumSingleShow(row: { show: { name: string }; votes: number }): CopySegment[] {
  return [
    { text: `${plural(row.votes, "vote")} on `, tone: "ink" },
    { text: row.show.name, tone: "show" },
  ];
}

/** "1,275 votes all time across 7 shows"; at one show just "1,040 votes all time" (never "across 1 show"). */
export function momentumFoot(d: Pick<SpeakerMomentumData, "votesTotal" | "showsCount">): string | null {
  if (d.votesTotal === null) return null;
  const base = `${plural(d.votesTotal, "vote")} all time`;
  return d.showsCount !== null && d.showsCount > 1 ? `${base} across ${plural(d.showsCount, "show")}` : base;
}

// ─── The inventory families (wave 3) ────────────────────────────────────────

/** Typographic quote marks around a verbatim quote or question. */
export function quoted(text: string): string {
  return `\u201C${text.trim()}\u201D`;
}

/** "Backing {guest} on {podcast}": the voices card's attribution line. */
export function voicesAttribution(d: Pick<NominationPair, "guest" | "podcast">): CopySegment[] {
  return [
    { text: "Backing ", tone: "ink" },
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "ink" },
    { text: d.podcast.name, tone: "show" },
  ];
}

/** "3 fans want this asked" / "1 fan wants this asked"; null when unknown. */
export function questionWantLine(wantCount: number | null): string | null {
  if (wantCount === null || wantCount < 1) return null;
  return `${plural(wantCount, "fan")} ${pluralWord(wantCount, "wants", "want")} this asked`;
}

/** "For {guest} on {podcast}": the question card's subject line. */
export function questionSubject(d: Pick<NominationPair, "guest" | "podcast">): CopySegment[] {
  return [
    { text: "For ", tone: "ink" },
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "ink" },
    { text: d.podcast.name, tone: "show" },
  ];
}

/** The catalyst card's eyebrow: the marketing reference's line, sentence case. */
export const CATALYST_EYEBROW = "Now backing this campaign";

/** The sanitized descriptor's length cap: an editorial one-liner, not a bio. */
export const DESCRIPTOR_MAX_CHARS = 90;

/**
 * The catalyst descriptor is the CARD's own copy describing the catalyst (a
 * quote is verbatim by right; this line is not), and the data hands us a raw X
 * bio — t.co pointers, trailing arrows, truncation stubs. Sanitize at the draw
 * seam so every data path (snapshot, live, a phase-3 override) passes through:
 * strip URLs and arrows, drop a trailing ellipsis-from-source, then keep whole
 * SENTENCES while they fit 90 chars; a first sentence too long falls back to
 * its first clause, then to whole words. Null when nothing survives — the card
 * then omits the line (no hole, see the draw).
 */
export function sanitizeDescriptor(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let text = raw
    .replace(/\bhttps?:\/\/\S+/gi, " ")
    .replace(/\b(?:t\.co|www\.[^\s]+)\/?\S*/gi, " ")
    .replace(/[→⇒➡]|->/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    // A truncated source ends in its own stub; a stripped pointer leaves its
    // separator behind. Drop both — but a sentence's own "." / "?" stays.
    .replace(/(?:\.\.\.|…)+$/, "")
    .replace(/[\s|·,;:\-–]+$/, "")
    .trim();
  if (!text) return null;
  // Whole sentences while they fit the cap.
  const sentences = text.split(/(?<=[.!?])\s+/);
  let out = "";
  for (const s of sentences) {
    const next = out ? `${out} ${s}` : s;
    if (next.length > DESCRIPTOR_MAX_CHARS) break;
    out = next;
  }
  if (out) return out;
  // The first sentence alone is over the cap: fall back to its first clause,
  // then to whole words. Never a mid-word cut, never our own "…" stub.
  const first = sentences[0];
  const clause = first.split(/[,;]/)[0].trim();
  if (clause && clause.length <= DESCRIPTOR_MAX_CHARS) return clause;
  let words = "";
  for (const w of first.split(" ")) {
    const next = words ? `${words} ${w}` : w;
    if (next.length > DESCRIPTOR_MAX_CHARS) break;
    words = next;
  }
  return words || null;
}

/**
 * "Confirmed. August 18, 2026." — the fact and its date, nothing else (the
 * register's replacement for "It's happening"). Locale pinned en-US, the date
 * parsed as UTC so the card never shifts a day with the build machine's zone.
 * Null without a date: no fact, no line.
 */
export function confirmedDateLine(confirmedOn: string | null): string | null {
  if (!confirmedOn) return null;
  const date = new Date(`${confirmedOn}T00:00:00Z`);
  if (Number.isNaN(date.getTime())) return null;
  const text = new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", year: "numeric", timeZone: "UTC" }).format(date);
  return `Confirmed. ${text}.`;
}

/** "{guest} on {podcast}": the pair as a statement (confirmed / episode cards). */
export function pairLine(d: Pick<NominationPair, "guest" | "podcast">): CopySegment[] {
  return [
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "ink" },
    { text: d.podcast.name, tone: "show" },
  ];
}

/** "Should {guest} go on {podcast}?": the public invitation's ask. */
export function invitationHeadline(d: Pick<NominationPair, "guest" | "podcast">): CopySegment[] {
  return [
    { text: "Should ", tone: "ink" },
    { text: d.guest.name, tone: "person" },
    { text: " go on ", tone: "ink" },
    { text: d.podcast.name, tone: "show" },
    { text: "?", tone: "ink" },
  ];
}

/** "Why {guest} belongs on {podcast}": the fan-video card's line. */
export function videoLine(d: Pick<NominationPair, "guest" | "podcast">): CopySegment[] {
  return [
    { text: "Why ", tone: "ink" },
    { text: d.guest.name, tone: "person" },
    { text: " belongs on ", tone: "ink" },
    { text: d.podcast.name, tone: "show" },
  ];
}

/** "Recorded by {fan}", under the video thumb; null without a name. */
export function videoByLine(fanName: string | null | undefined): string | null {
  return fanName && fanName.trim() ? `Recorded by ${fanName.trim()}` : null;
}

/** The journey card needs this many prior shows to be a path. */
export const JOURNEY_MIN_SHOWS = 3;

/** "{guest} has already sat in every other chair." (the marketing reference's line, named). */
export function journeyHeadline(d: Pick<NominationPair, "guest">): CopySegment[] {
  return [
    { text: d.guest.name, tone: "person" },
    { text: " has already sat in every other chair.", tone: "ink" },
  ];
}

/** "{n} shows so far. {podcast} has not asked yet." */
export function journeySub(d: Pick<NominationJourneyData, "podcast" | "priorShows">): CopySegment[] {
  return [
    { text: `${plural(d.priorShows.length, "show")} so far. `, tone: "ink" },
    { text: d.podcast.name, tone: "show" },
    { text: " has not asked yet.", tone: "ink" },
  ];
}

/** Under the journey's target plate. */
export const JOURNEY_NEXT_LABEL = "The next chair";

/**
 * "+2 earlier shows": the journey chart's collapse note when more chairs exist
 * than the chart draws. Drawn chairs + this figure always equal the sub's
 * count — the chart never silently drops a chair (review round 3, J1).
 */
export function journeyEarlierNote(n: number): string {
  return `+${formatCount(n)} earlier ${pluralWord(n, "show")}`;
}

/** The CTA label presets. One verb, names the action's result. */
export const CTA_VOTE = "Vote";
/**
 * The nomination card's own button (BLD-2494, Brian's copy, verbatim). The other
 * families keep `CTA_VOTE`; only the "Get X on Y" family and its tone variants
 * wear this.
 */
export const CTA_MAKE_IT_HAPPEN = "Make This Happen";
/** The pitch poster's button: the headline argues for the pairing, the button asks for it. */
export const CTA_MAKE_IT = "Make it happen";
export const CTA_NOMINATE = "Nominate";
export const CTA_WATCH = "Watch";
export const SITE_LABEL = "dlogos.xyz";

/**
 * An admin's free-text CTA label renders VERBATIM (their words, the register
 * applies to the presets only), except: leading/trailing whitespace stripped
 * and newlines collapsed (a canvas button is one line).
 */
export function normalizeCtaLabel(label: string): string {
  return label.replace(/\s+/g, " ").trim();
}

export interface ResolvedCta {
  label: string;
  style: Exclude<CtaStyle, "none"> | "none";
  align: CtaAlign;
}

/**
 * The one place a card's CTA config becomes what the footer draws: absent or
 * null falls to the family's default (its own style and label — primary for
 * most families, "none" for the outcome cards); a label that normalizes to
 * nothing keeps the default label under the chosen style; "none" survives as
 * "none" (the footer then draws no button).
 */
export function resolveCta(
  cta: CardCta | null | undefined,
  defaultLabel: string,
  defaultStyle: CtaStyle = "primary",
  defaultAlign: CtaAlign = "left",
): ResolvedCta {
  if (!cta) return { label: defaultLabel, style: defaultStyle, align: defaultAlign };
  const label = normalizeCtaLabel(cta.label);
  // An ABSENT align keeps the family's own; only an explicit override moves the
  // button. That is what lets a centred composition stay centred by default and
  // still be pulled left by an admin who wants it there.
  return { label: label || defaultLabel, style: cta.style ?? defaultStyle, align: cta.align ?? defaultAlign };
}

/**
 * The footer signature from the site-wide config: the configured URL as people
 * would type it (no scheme, no `www.`, no trailing slash), or `dlogos.xyz` when
 * none is set.
 */
export function siteLabelFor(cta: CardCta | null | undefined): string {
  const url = cta?.url?.trim();
  if (!url) return SITE_LABEL;
  return url.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/\/+$/, "") || SITE_LABEL;
}

/**
 * What the footer prints: the card's own share link when it carries one, else
 * the configured URL, else the domain. Every draw site goes through this
 * (pinned by siteLabel.test.ts), so a link cannot reach one family's footer and
 * miss another's.
 */
export function resolveSiteLabel(cta: CardCta | null | undefined): string {
  const custom = cta?.siteLabel ? normalizeCtaLabel(cta.siteLabel) : "";
  return custom || siteLabelFor(cta);
}

/**
 * The first label that fits the room the footer has: the resolved label, then
 * the configured URL, then the domain. A shrunk URL nobody can read is worse
 * than a shorter one, so this never scales text.
 */
export function fitSiteLabel(label: string, measure: (text: string) => number, maxWidth: number, fallback: string = SITE_LABEL): string {
  for (const candidate of [label, fallback]) {
    if (candidate === SITE_LABEL) return candidate;
    if (maxWidth > 0 && measure(candidate) <= maxWidth) return candidate;
  }
  return SITE_LABEL;
}

/** Concatenate segments for measuring / tests. */
export function segmentsText(segments: CopySegment[]): string {
  return segments.map((s) => s.text).join("");
}

// ─── The v3 print set ──────────────────────────────────────────────────────
//
// One rule governs everything below: a card states a fact the page HOLDS, or it
// is withheld. Nothing here computes a figure the loaders did not measure, and
// every sentence that names a number takes it as an argument rather than
// deriving it, so `availability.ts` and the draw cannot disagree about whether
// a card has something to say.

/** "1,486 votes" with the count first, for a line that leads with the figure. */
export function votesFor(count: number): string {
  return plural(count, "vote");
}

/** The tally's own second line: "across 7 shows." A single show is named instead. */
export function tallyAcross(showsCount: number | null): string | null {
  if (showsCount === null || showsCount < 1) return null;
  return `across ${plural(showsCount, "show")}.`;
}

/** "votes for {Speaker}" — the tally's lead-in, person-inked. */
export function votesForSpeaker(d: Pick<SpeakerCardData, "speaker">): CopySegment[] {
  return [
    { text: "votes for ", tone: "ink" },
    { text: d.speaker.name, tone: "person" },
  ];
}

/** The rooms card: "shows fans want {Speaker} on." */
export function roomsHeadline(d: Pick<SpeakerCardData, "speaker">): CopySegment[] {
  return [
    { text: "shows fans want ", tone: "ink" },
    { text: d.speaker.name, tone: "person" },
    { text: " on.", tone: "ink" },
  ];
}

/** "+ 4 more shows", or null when nothing is left over. */
export function moreShowsChip(showsCount: number | null, drawn: number): string | null {
  if (showsCount === null) return null;
  const rest = showsCount - drawn;
  return rest > 0 ? `+ ${plural(rest, "more show")}` : null;
}

/**
 * The label over a row of real voters.
 *
 * A COUNT WOULD BE A FABRICATED METRIC and this is where it nearly shipped. The
 * obvious chip is "+ N more fans" for `votesTotal - drawn` — but a vote total is
 * not a headcount: one fan can vote for several guests on a show, and across a
 * speaker's shows the same fan can appear many times. There is no read anywhere
 * that answers "how many PEOPLE", so no card states one. The magnitude the page
 * does know is stated as VOTES, in its own line, and this row says only what it
 * is: some of the people who cast them.
 */
export const RECENT_VOTERS_LABEL = "Recent voters";

/** The duel's gap chip: "819 votes ahead". Null unless both counts are known. */
export function duelGap(leader: number, runnerUp: number): string | null {
  const gap = leader - runnerUp;
  if (gap <= 0) return null;
  return `${plural(gap, "vote")} ahead`;
}

/** "votes for {Speaker}, show by show." */
export function duelSubject(d: Pick<SpeakerCardData, "speaker">): CopySegment[] {
  return [
    { text: "votes for ", tone: "ink" },
    { text: d.speaker.name, tone: "person" },
    { text: ", show by show.", tone: "ink" },
  ];
}

export const PODCAST_DUEL_FOOT = "The top two on the board.";
export const PODIUM_EYEBROW = "The top of the board for";
export const WALL_EYEBROW = "The board for";
export const WALL_FOOT = "guests nominated.";
export const BOARD_LEAD = "guests nominated on";
export const CROWD_LEAD = "votes on";

/**
 * The crowd's sentence: named voters, then the remainder, then who they voted
 * for. `total` is the REAL count; the remainder is what is left after the names
 * actually drawn, so the two halves cannot add up to more than the page holds.
 */
/**
 * The crowd's sentence: the people it can name, and who they voted for.
 *
 * IT DOES NOT COUNT THE REST, for the reason in `RECENT_VOTERS_LABEL`: the only
 * remainder available is `votesTotal - namesDrawn`, and votes are not people.
 * The card states the vote total on its own line instead, where it is true.
 */
export function crowdSentence(names: string[], subject: CopySegment[]): CopySegment[] {
  const out: CopySegment[] = [];
  names.forEach((name, i) => {
    if (i > 0) out.push({ text: i === names.length - 1 ? " and " : ", ", tone: "ink" });
    out.push({ text: name, tone: "ink" });
  });
  out.push({ text: names.length === 1 ? " voted for " : " voted for ", tone: "ink" });
  return out.concat(subject);
}

/** "1,486 votes in all." */
export function votesInAll(total: number): string {
  return `${plural(total, "vote")} in all.`;
}

/** The plinth: "votes put {Speaker} here." */
export function plinthHeadline(d: Pick<SpeakerCardData, "speaker">): CopySegment[] {
  return [
    { text: "votes put ", tone: "ink" },
    { text: d.speaker.name, tone: "person" },
    { text: " here.", tone: "ink" },
  ];
}

/**
 * "#1 of 312 guests" — the plinth's rank chip, or NULL.
 *
 * TWO FACTS, AND BOTH HAVE TO BE READ. The chip claims a position AND a field
 * size, so it is dropped unless the loader established that this speaker leads
 * the board and that it knows how many guests are on it. A speaker who is not
 * the top guest gets no chip (the card's own premise is the top of a board), and
 * a leader on a board of unknown size gets no chip either, because "#1 of ?" is
 * the half-claim the withhold rules exist to prevent. The card still draws: the
 * ring and the sentence carry it, and nothing anywhere reads as a zero.
 */
export function plinthRankChip(standing: SpeakerBoardStanding | null | undefined): string | null {
  if (!standing || !standing.isTopGuest) return null;
  const guests = standing.guestCount;
  if (guests === null || guests === undefined || guests < 1) return null;
  return `#1 of ${plural(guests, "guest")}`;
}

/** "on {Show} board." */
export function plinthFoot(show: { name: string }): CopySegment[] {
  return [
    { text: "on ", tone: "muted" },
    { text: show.name, tone: "show" },
    { text: " board.", tone: "muted" },
  ];
}

/** The voters card's whole line: "1,033 votes for {Guest} on {Show}." */
export function votersLine(d: Pick<NominationCardData, "guest" | "podcast">, votes: number): CopySegment[] {
  return [
    { text: formatCount(votes), tone: "ink" },
    { text: ` ${pluralWord(votes, "vote")} for `, tone: "ink" },
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "ink" },
    { text: d.podcast.name, tone: "show" },
    { text: ".", tone: "ink" },
  ];
}

/**
 * The gap to the next rung, and the rung. Null when there is no rung left —
 * past the ladder's top the card has nothing to count down to and is withheld.
 */
export function rungGap(votes: number): { gap: number; rung: number } | null {
  const rung = nextMilestone(votes);
  if (rung === null) return null;
  const gap = rung - votes;
  return gap > 0 ? { gap, rung } : null;
}

/** "votes to 2,500." with the rung at display weight. */
export function rungHeadline(rung: number): CopySegment[] {
  return [
    { text: "votes to ", tone: "ink" },
    { text: formatCount(rung), tone: "ink" },
    { text: ".", tone: "ink" },
  ];
}

/** "for {Guest} on {Show}" — the small line under a hero figure. */
export function forPair(d: Pick<NominationCardData, "guest" | "podcast">): CopySegment[] {
  return [
    { text: "for ", tone: "muted" },
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "muted" },
    { text: d.podcast.name, tone: "show" },
  ];
}

export const HOST_EYEBROW = "For the host of";
export const HOST_FOOT = "Your audience named the guest.";
export const CTA_SEE_BOARD = "See the board";

/** "votes for {Guest}" ("vote for" at 1) — the host card answers from the paper side. */
export function votesForGuest(d: Pick<NominationCardData, "guest" | "votes">): CopySegment[] {
  return [
    { text: `${pluralWord(d.votes ?? 0, "vote")} for `, tone: "ink" },
    { text: d.guest.name, tone: "person" },
  ];
}

/**
 * The first-movers card's own ceiling. Above it a real numeral carries the
 * card, so the "you could be vote N" framing retires rather than competing.
 */
export const FIRST_MOVERS_MAX_VOTES = SMALL_COUNT_FLOOR;

export const FIRST_MOVERS_LEAD = "You could be";

/** "vote 5" — the reader's own place, which is the count plus one. */
export function firstMoversSeat(votes: number): string {
  return formatCount(votes + 1);
}

/** "4 votes so far for {Guest} on {Show}." */
export function firstMoversFoot(d: Pick<NominationCardData, "guest" | "podcast">, votes: number): CopySegment[] {
  return [
    { text: plural(votes, "vote"), tone: "ink" },
    { text: " so far for ", tone: "muted" },
    { text: d.guest.name, tone: "person" },
    { text: " on ", tone: "muted" },
    { text: d.podcast.name, tone: "show" },
    { text: ".", tone: "muted" },
  ];
}

/** The rally poster's chip: "1,033 votes so far". */
export function rallyVotesChip(votes: number): string {
  return `${plural(votes, "vote")} so far`;
}

export const RALLY_GET = "Get";
export const RALLY_ON = "on";

/**
 * The same segments in the muted register: every `ink` token becomes `muted`,
 * and the person / show inks are LEFT ALONE because those are identity, not
 * emphasis. Used where a sentence is a footnote under a hero figure rather than
 * the headline it was written as.
 */
export function muted(segments: CopySegment[]): CopySegment[] {
  return segments.map((s) => (s.tone === "ink" || s.tone === undefined ? { ...s, tone: "muted" as const } : s));
}
