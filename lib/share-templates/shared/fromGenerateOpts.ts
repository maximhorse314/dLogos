/**
 * Canvas Share candidates — the pure mappers behind the PRODUCTION default
 * cards (Task 1 of the admin-hub sweep).
 *
 * The `ensure*` chokepoints in `lib/canvas-share/generate.ts` hand these their
 * ALREADY-RESOLVED opts — `withEntityOverrides` has substituted the persisted
 * image overrides and carried `ctaLabel`/`ctaStyle` along (`ResolvedShareCta`)
 * BEFORE anything here runs. Nothing in this module fetches; it only reshapes.
 *
 * Two rules the shapes enforce:
 *  - X-less safe: no mapper consumes a handle. A card is names + images.
 *  - A count we were not given is null, never 0 (the register's rule). The
 *    podcast and speaker chokepoints DO read their board now (`podcastBoardFacts`
 *    / `speakerBoardFacts` in generate.ts, on a cache miss), but that read is
 *    best-effort: when it fails, or when no podcast id was passed to read with,
 *    the fields simply are not there and the card says less ("Who do you want on
 *    {show}?") instead of claiming an empty board.
 */

import type { ShareToneId } from "@/lib/share-templates/types";
import type { ShareCtaAlign, ShareCtaStyle } from "@/schemas/admin-ops/shareOverrides";
import { resolveEffectiveShareImages, type RawShareImages, type ShareOverrides } from "@/lib/share-templates/effectiveImages";
import { pledgeCardKind, type PledgeCardTemplate } from "./types";
import type { CandidateData, CardCta, NominationPledgeCardData, PersonMark, PodcastCardData, ShowMark, SpeakerCardData } from "./types";
import type { RenderOptions } from "../render";
import { resolvePersonImage, resolveShowImage } from "./resolve";

/** The resolved opts' CTA fields (populated by `resolveEffectiveShareImages`). */
export interface CardCtaSource {
  ctaLabel?: string;
  /** `""` is the boundary's "clear this key" and means no override here. */
  ctaStyle?: ShareCtaStyle | "";
  /** Same rule. Absent leaves the family's own alignment. */
  ctaAlign?: ShareCtaAlign | "";
  /** The entity's share link as printed (`dlogos.xyz/d/<alias>`), resolved by the mint path. */
  siteLabel?: string | null;
}

export interface GuestCardSource extends CardCtaSource {
  guestName: string;
  podcastName: string;
  guestImageUrl?: string;
  podcastImageUrl?: string;
  voteCount?: number | null;
  customTitle?: string | null;
}

/**
 * The show's board, when the chokepoint managed to read it (`podcastBoardFacts`
 * in generate.ts). Every field is optional and every ABSENT one stays null/empty
 * — an unread board is unknown, not empty, and the family draws less rather than
 * claiming "No guests nominated yet." about a show that may have hundreds.
 */
export interface PodcastCardSource extends CardCtaSource {
  podcastName: string;
  podcastImageUrl?: string;
  nominationsCount?: number | null;
  votesTotal?: number | null;
  topGuests?: PodcastCardData["topGuests"];
}

/** The speaker's shows, same rule as `PodcastCardSource`. */
export interface SpeakerCardSource extends CardCtaSource {
  guestName: string;
  guestImageUrl?: string;
  showsCount?: number | null;
  votesTotal?: number | null;
  topShows?: SpeakerCardData["topShows"];
}

/**
 * The persisted CTA as the card's `cta`, or undefined when nothing was set (the
 * family then renders its own default through `resolveCta`). A label with no
 * style keeps the style from below it (the site-wide template config, then the
 * family's own: gold on the pledge cards, not a forced primary); a style with no
 * label keeps the family's default label (`resolveCta` falls back when the label
 * normalizes to nothing). `"none"` survives — it is a real instruction to draw
 * no button.
 */
export function ctaFromOpts(opts: CardCtaSource): CardCta | undefined {
  const label = opts.ctaLabel?.trim() ?? "";
  const style = opts.ctaStyle || undefined;
  const align = opts.ctaAlign || undefined;
  const siteLabel = opts.siteLabel?.trim() || undefined;
  // A link with no CTA override carries no style, so the family keeps its own
  // button (a "none" outcome card stays buttonless, the podium stays gold).
  if (!label && !style && !align) return siteLabel ? { label: "", siteLabel } : undefined;
  // `align` stays UNDEFINED when it was not overridden, so `resolveCta` falls
  // back to the family's own default rather than to a hardcoded "left" that
  // would silently un-centre the compositions built on a centre spine.
  return { label, ...(style ? { style } : null), ...(align ? { align } : null), ...(siteLabel ? { siteLabel } : null) };
}

/**
 * Guest default + the four tone variants (gd / gc / gt / gr / gh): one family,
 * `nomination-default`, with the tone deciding the words (`nominationToneHeadline`
 * in copy.ts). `voteCount` maps through as given — a real 0 stays 0 (the draw's
 * own small-count floor keeps it off the card); only an absent count is null.
 */
export function guestCardFromOpts(opts: GuestCardSource, tone: ShareToneId = "default"): CandidateData {
  return {
    kind: "nomination-default",
    data: {
      guest: { name: opts.guestName, imageUrl: resolvePersonImage(opts.guestImageUrl) },
      podcast: { name: opts.podcastName, imageUrl: resolveShowImage(opts.podcastImageUrl) },
      votes: typeof opts.voteCount === "number" ? opts.voteCount : null,
      tone,
      customTitle: opts.customTitle ?? null,
      cta: ctaFromOpts(opts) ?? null,
    },
  };
}

export interface PledgeCardSource extends GuestCardSource {
  /** The confirmed pledge's total, or null when the fan chose not to show it. */
  amountCents: number | null;
  /** As listed publicly, or null when they chose privacy. `imageUrl` arrives raw (a profile filename or URL). */
  backer: { name: string; imageUrl: string | null } | null;
  /** Already resolved + proxied by the loader (`organizationLogoUrl`). */
  beneficiary: { name: string; logoUrl: string | null } | null;
}

/**
 * One of the three pledge templates for the rally deck. The pair resolves as the
 * tone cards' does; the backer's photo resolves as a PERSON (a bare profile
 * filename goes to the avatars bucket first, g66); the logo is passed through.
 */
export function pledgeCardFromOpts(opts: PledgeCardSource, template: PledgeCardTemplate): CandidateData {
  const data: NominationPledgeCardData = {
    guest: { name: opts.guestName, imageUrl: resolvePersonImage(opts.guestImageUrl) },
    podcast: { name: opts.podcastName, imageUrl: resolveShowImage(opts.podcastImageUrl) },
    amountCents: typeof opts.amountCents === "number" && opts.amountCents > 0 ? opts.amountCents : null,
    backer: opts.backer ? { name: opts.backer.name, imageUrl: resolvePersonImage(opts.backer.imageUrl) } : null,
    beneficiary: opts.beneficiary ? { name: opts.beneficiary.name, logoUrl: opts.beneficiary.logoUrl } : null,
    cta: ctaFromOpts(opts) ?? null,
  };
  return { kind: pledgeCardKind(template), data };
}

/** The show's global pd.jpg. Figures the caller did not read stay null, not 0. */
export function podcastCardFromOpts(opts: PodcastCardSource): CandidateData {
  return {
    kind: "podcast-default",
    data: {
      podcast: { name: opts.podcastName, imageUrl: resolveShowImage(opts.podcastImageUrl) },
      nominationsCount: opts.nominationsCount ?? null,
      votesTotal: opts.votesTotal ?? null,
      topGuests: opts.topGuests ?? [],
      cta: ctaFromOpts(opts) ?? null,
    },
  };
}

/** The speaker's global sd.jpg. Same rule: a figure not read is not claimed. */
export function speakerCardFromOpts(opts: SpeakerCardSource): CandidateData {
  return {
    kind: "speaker-default",
    data: {
      speaker: { name: opts.guestName, imageUrl: resolvePersonImage(opts.guestImageUrl) },
      showsCount: opts.showsCount ?? null,
      votesTotal: opts.votesTotal ?? null,
      topShows: opts.topShows ?? [],
      cta: ctaFromOpts(opts) ?? null,
    },
  };
}

/**
 * The admin's persisted background photo (resolved by the chokepoint like every
 * other image override) as the renderer's per-render background. Blank is null:
 * the card then draws plain paper.
 */
export function renderOptionsFromOpts(opts: { backgroundUrl?: string }): RenderOptions {
  return { backgroundUrl: opts.backgroundUrl || null };
}

/** One family's item plus what the renderer is handed alongside it. */
export interface AppliedCandidate {
  item: CandidateData;
  renderOptions: RenderOptions;
}

/**
 * Persisted `share_overrides` applied onto ANY candidate family (the hub's
 * gallery seam). Goes through `resolveEffectiveShareImages` — the ONE
 * substitution rule the `ensure*` chokepoints use — then re-maps its outputs
 * onto the marks: the speaker override reaches the card's own person slot
 * (guest or speaker), the podcast override the show plate, the background into
 * `RenderOptions`, the CTA onto `data.cta`. It NEVER touches the other people
 * on a card (quote voices, board rows): those are real individuals, not this
 * page's identity. Returns the SAME item when nothing applies.
 */
export function applyOverridesToCandidate(
  item: CandidateData,
  overrides: ShareOverrides | null | undefined,
  extra?: { siteLabel?: string | null },
): AppliedCandidate {
  const resolved = resolveEffectiveShareImages<RawShareImages>({}, overrides);
  const renderOptions: RenderOptions = { backgroundUrl: resolved.backgroundUrl || null };
  const person = resolved.guestImageUrl ? resolvePersonImage(resolved.guestImageUrl) : null;
  const show = resolved.podcastImageUrl ? resolveShowImage(resolved.podcastImageUrl) : null;
  // The page's share link rides on the CTA, the one thing every family already
  // hands its footer, so the gallery and the public sections print what is shared.
  const cta = ctaFromOpts({ ...resolved, siteLabel: extra?.siteLabel }) ?? null;
  if (!person && !show && !cta && !renderOptions.backgroundUrl) return { item, renderOptions };

  const swapPerson = (mark: PersonMark): PersonMark => (person ? { ...mark, imageUrl: person } : mark);
  const swapShow = (mark: ShowMark): ShowMark => (show ? { ...mark, imageUrl: show } : mark);
  const withCta = <T extends { cta?: CardCta | null }>(d: T): T => (cta ? { ...d, cta } : d);

  switch (item.kind) {
    case "podcast-default":
      return { item: { kind: item.kind, data: withCta({ ...item.data, podcast: swapShow(item.data.podcast) }) }, renderOptions };
    case "podcast-leaderboard":
      return { item: { kind: item.kind, data: withCta({ ...item.data, podcast: swapShow(item.data.podcast) }) }, renderOptions };
    case "speaker-default":
      return { item: { kind: item.kind, data: withCta({ ...item.data, speaker: swapPerson(item.data.speaker) }) }, renderOptions };
    case "speaker-momentum":
      return { item: { kind: item.kind, data: withCta({ ...item.data, speaker: swapPerson(item.data.speaker) }) }, renderOptions };
    case "podcast-board":
    case "podcast-wall":
    case "podcast-duel":
    case "podcast-crowd":
    case "podcast-podium":
      return { item: { kind: item.kind, data: withCta({ ...item.data, podcast: swapShow(item.data.podcast) }) }, renderOptions };
    case "speaker-tally":
    case "speaker-tally-centred":
    case "speaker-rooms":
    case "speaker-duel":
    case "speaker-crowd":
    case "speaker-plinth":
      return { item: { kind: item.kind, data: withCta({ ...item.data, speaker: swapPerson(item.data.speaker) }) }, renderOptions };
    // Every nomination family binds the same {guest, podcast} pair. Enumerated
    // (not a default) so a future non-pair kind fails to compile here instead of
    // silently being handed a pair it does not have; the cast only widens the
    // union the case list has already proven.
    case "nomination-default":
    case "nomination-milestone":
    case "nomination-voices":
    case "nomination-question":
    case "nomination-catalyst":
    case "nomination-generic":
    case "nomination-invitation":
    case "nomination-confirmed":
    case "nomination-episode-live":
    case "nomination-video":
    case "nomination-journey":
    case "nomination-voters":
    case "nomination-next-rung":
    case "nomination-to-the-host":
    case "nomination-first-movers":
    case "nomination-rally-poster":
    // The pledge families bind the same pair. The BENEFICIARY's logo is
    // deliberately not overridable here: it is a third party's mark, and an
    // admin's "podcast image" is not a licence to repaint a charity.
    case "nomination-pledge-pot":
    case "nomination-pledge-milestone":
    case "nomination-pledge-backers":
    case "nomination-pledge-backer":
    case "nomination-pledge-founding":
    case "nomination-pledge-cause":
    case "nomination-pledge-figure":
    case "nomination-pledge-pair":
    case "nomination-voter":
    case "nomination-boost":
    case "nomination-catalyst-card": {
      const d = item.data as { guest: PersonMark; podcast: ShowMark; cta?: CardCta | null };
      const data = withCta({ ...d, guest: swapPerson(d.guest), podcast: swapShow(d.podcast) });
      return { item: { ...item, data } as CandidateData, renderOptions };
    }
    // No page identity marks: only the CTA (the printed link) applies.
    case "episode-moment":
      return { item: { kind: item.kind, data: withCta({ ...item.data }) }, renderOptions };
    case "poll-default":
      return { item: { kind: item.kind, data: withCta({ ...item.data }) }, renderOptions };
    default: {
      const exhausted: never = item;
      throw new Error(`Unknown candidate kind: ${(exhausted as CandidateData).kind}`);
    }
  }
}
