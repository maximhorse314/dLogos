import { PLEDGE_CARD_TEMPLATES, type PledgeCardTemplate } from "@/lib/share-templates/shared/types";
import type { ShareToneId } from "@/lib/share-templates/types";
import {
  cleanShareSubject,
  shareImageEntry,
  shareImagesOf,
  type ShareImageKey,
  type ShareImageRef,
  type ShareImageRequest,
  type ShareTheme,
} from "@/lib/share-templates/registry";

/**
 * The rally step's share cards: which slides the deck offers, in what order, and which registry
 * image each one is. Every slide but an uploaded one is a registry image at a deterministic
 * address (`slideRequest`): the tone slides by the pairing's slugs, the fan's own slides (voter,
 * pledge, boost) also by the signed-in fan's profile slug. The admin's uploaded cards are finished
 * files, shared as `?t=c{slot}`. The deck itself is the one share carousel.
 */

/** The registry's nomination tones (the vote card in its five voices), each with its image key and label. */
const TONE_IMAGES = shareImagesOf("nomination", { role: "og", scope: "page" }).flatMap((image) => {
  const { tone, label } = shareImageEntry(image);
  return tone ? [{ tone, image, label }] : [];
});

/**
 * How the deck shows each tone (its emoji, and its place in the deck, which is not registry
 * order). Keyed by every tone, so a tone without a look does not compile.
 */
const DECK_TONE_LOOK: Record<ShareToneId, { emoji: string; order: number }> = {
  default: { emoji: "✨", order: 0 },
  casual: { emoji: "\u{1F4AC}", order: 1 },
  hype: { emoji: "\u{1F525}", order: 2 },
  thoughtful: { emoji: "\u{1F914}", order: 3 },
  rally: { emoji: "\u{1F3AF}", order: 4 },
};

/** The deck's tone slides: exactly the registry's nomination tones, in deck order. */
export const SHARE_TONES: { id: ShareToneId; label: string; emoji: string }[] = TONE_IMAGES.map(({ tone, label }) => ({
  id: tone,
  label,
  emoji: DECK_TONE_LOOK[tone].emoji,
})).sort((a, b) => DECK_TONE_LOOK[a.id].order - DECK_TONE_LOOK[b.id].order);

/* ── Which cards this step is allowed to offer ─────────────────────── */

/**
 * A card the fan can page to. Tone slides are the five templates that have
 * always been here; backer slides are the pledge and boost cards.
 */
export type ShareSlide =
  | { id: string; label: string; kind: "tone"; tone: ShareToneId }
  /**
   * The fan's own pledge, as one of the three pledge templates (the candidates
   * register's `nomination-pledge-{cause,figure,pair}`, `draw-pledge-card.ts`).
   * `withAmount` is the fan's "Include pledge amount" choice; the figure and the
   * pair are about the amount and are not minted without it (`pledgeCardSlides`).
   */
  | { id: string; label: string; kind: "pledge"; template: PledgeCardTemplate; withAmount: boolean }
  /** A committed BOOST (registry `nomination.boost` / `nomination.boost-quiet`). */
  | { id: string; label: string; kind: "backer"; backer: "boost"; withAmount: boolean }
  /**
   * The fan's own position on the board (registry `nomination.voter`). Minted ONLY from a real ordinal (see `voterCardNumber`): a "#0" or a
   * guessed position is a false claim about where someone stands publicly, which
   * is the same rule the voted card's own line follows.
   */
  | { id: string; label: string; kind: "voter"; voterNumber: number }
  /**
   * One of the nomination's OWN admin-uploaded cards (`custom_share_templates`).
   * ALL of them, not only the ones curated into the guest page's hero carousel
   * (Ankit, 2026-09-04 — see `nominationCustomCards`). Not drawn at all — the
   * `imageUrl` is the finished object already sitting in storage, outside the registry.
   */
  | { id: string; label: string; kind: "custom"; slot: number; imageUrl: string };

/** One admin-uploaded card for this nomination, as `shareCardSlides` wants it. */
export interface NominationCustomCard {
  slot: number;
  imageUrl: string;
}

/**
 * What the flow actually knows about money, and nothing else.
 *
 * BOTH FIELDS ARE COMMITTED FACTS OR NULL. An amount typed into a field, an
 * amount a fan selected but has not confirmed, and an amount read from a draft
 * are all null as far as this type is concerned — the only writer is a server
 * row that exists. That is the same gate that decides `pledgedAmountCents` on
 * the share message, deliberately, so the card and the text cannot disagree
 * about whether a pledge happened.
 */
export interface BackingFacts {
  /** A confirmed pledge's total, or null. */
  pledgeAmountCents: number | null;
  /**
   * A confirmed boost's total, or null.
   *
   * NOTHING SUPPLIES THIS TODAY. Boost happens outside the takeover and the
   * flow has no boost read at all (the only mention of boost in this whole
   * directory is the hardcoded `boostedAmountCents: 0` on the share message's
   * VoteResult). The field, the slide and the checkbox are wired and tested so
   * the boost round is one read away; until that read exists the boost card is
   * unreachable, which is the honest state rather than a card drawn from a
   * number nobody has.
   */
  boostAmountCents: number | null;
  /** The backer as they are listed publicly, or null when they are not named. */
  backerName: string | null;
  /**
   * The backer's own photo (a raw profile `image_url`, resolved at draw time),
   * or null. Only drawn beside a named backer: a private backer gets no mark.
   */
  backerImageUrl?: string | null;
  /** The pledge's beneficiary, from the confirmed row, or null when none is set. */
  beneficiary?: { name: string; logoUrl: string | null } | null;
}

/** A positive, finite figure. Zero is not an amount and neither is NaN. */
function realAmount(cents: number | null | undefined): number | null {
  return typeof cents === "number" && Number.isFinite(cents) && cents > 0 ? cents : null;
}

/**
 * A real board position, or nothing.
 *
 * Same shape as `realAmount` and for the same reason: the signed card renders
 * its ordinal only when the read answered, and a card minted from 0 (or from a
 * fractional or negative value a bad read could produce) would print a position
 * nobody holds.
 */
export function voterCardNumber(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : null;
}

/** What the slide is labelled in the deck. Separated so it and its test cannot drift. */
export function voterCardLabel(voterNumber: number): string {
  return `Voter #${voterNumber.toLocaleString("en-US")}`;
}

/** A pledge template's slide id, and the one the deck opens on after a pledge. */
export function pledgeSlideId(template: PledgeCardTemplate): string {
  return `pledge-${template}`;
}
export const PLEDGE_LEAD_SLIDE_ID = pledgeSlideId("cause");

const PLEDGE_SLIDE_LABEL: Record<PledgeCardTemplate, string> = {
  cause: "Pledged, your cause",
  figure: "Pledged, the figure",
  pair: "Pledged, the pair",
};

/**
 * The pledge slides a confirmed pledge earns, in deck order.
 *
 * WITH THE AMOUNT, all three. WITHOUT IT, THE CAUSE CARD ALONE: it names the
 * backer and the cause and simply omits the figure, which is what "Include
 * pledge amount" off asks for. The figure card is nothing without its figure,
 * and the pair card without the amount is the invitation card the deck already
 * carries, so neither is offered rather than drawn hollow (the register's
 * withhold rule, `availability.ts`, says the same for the gallery).
 *
 * THE CAUSE CARD NEEDS ITS CAUSE. A confirmed row read back without its
 * beneficiary would draw a blank where the cause goes, so that card is withheld
 * (`hasCause` false) and the deck opens on whichever pledge template remains.
 */
export function pledgeCardSlides(includeAmount: boolean, hasCause = true): Extract<ShareSlide, { kind: "pledge" }>[] {
  return PLEDGE_CARD_TEMPLATES.filter((template) =>
    template === "cause" ? hasCause : includeAmount,
  ).map((template) => ({
    id: pledgeSlideId(template),
    label: PLEDGE_SLIDE_LABEL[template],
    kind: "pledge",
    template,
    withAmount: includeAmount,
  }));
}

/**
 * The slides this step may show, in order.
 *
 * THE ONLY PLACE A MONEY SLIDE IS MINTED. The three pledge templates exist when
 * and only when a committed pledge amount does, and the boost card the same for
 * a boost — so the cause card drawn WITHOUT the figure is gated exactly as
 * tightly as the ones that show it. It has to be: it says "pledged" either way,
 * which is a claim about the fan whether or not a number sits under it.
 *
 * `includeAmount` chooses WHAT the pledge slides draw (and, for the two that
 * are about the amount, whether they are offered at all: `pledgeCardSlides`).
 * It cannot conjure a slide, so a toggle left on from a previous render is
 * harmless.
 */
export function shareCardSlides(
  facts: BackingFacts,
  includeAmount: boolean,
  /**
   * The sharer's own position on the board, whenever it is known — from the vote
   * this flow just committed, or from the ordinal they clicked to get here.
   */
  voterNumber: number | null = null,
  /**
   * The nomination's own admin-uploaded cards (the same ones the guest page's
   * hero carousel shows, plus the ones it does not), ordered by
   * `nominationCustomCards`.
   * Empty for the (large) majority of nominations nobody has uploaded art for.
   */
  customCards: NominationCustomCard[] = []
): ShareSlide[] {
  const slides: ShareSlide[] = [];

  /*
   * THE DEFAULT CARD LEADS, THE NOMINATION'S OWN CURATED CARDS FOLLOW IT, AND
   * THE FAN'S OWN CARDS COME AFTER THAT.
   *
   * The default tone is the canonical nomination card — the one production keeps
   * warm in storage on every vote, and the one a link unfurls to — so it opens
   * the deck. `customCards` are ALSO about the pairing rather than about this
   * fan — they are the same cards a visitor already sees on this exact page's
   * hero carousel before ever reaching Rally — so they sit right behind the
   * default, ahead of the fan-specific slides: their board position first, then
   * what they backed it with.
   *
   * NOTHING HERE DECIDES WHAT IS ON SCREEN. An earlier cut put the voter card at
   * slide 0 precisely so a fan who clicked their ordinal would land on it, the
   * deck opening on slide 0 with no pointer to keep in step. That coupling is
   * gone: `RallyStep` takes an explicit `initialCardId`, so the card that opens is
   * chosen by the caller that knows why the step opened, and the ORDER is free to
   * be the same for everybody.
   */
  const [leadTone, ...restTones] = SHARE_TONES;
  slides.push({ id: `tone-${leadTone.id}`, label: leadTone.label, kind: "tone", tone: leadTone.id });

  for (const card of customCards) {
    slides.push({ id: `custom-${card.slot}`, label: `Card ${card.slot}`, kind: "custom", slot: card.slot, imageUrl: card.imageUrl });
  }

  const voter = voterCardNumber(voterNumber);
  if (voter !== null) {
    slides.push({ id: "voter", label: voterCardLabel(voter), kind: "voter", voterNumber: voter });
  }

  if (realAmount(facts.pledgeAmountCents) !== null) {
    slides.push(...pledgeCardSlides(includeAmount, Boolean(facts.beneficiary?.name)));
  }
  if (realAmount(facts.boostAmountCents) !== null) {
    slides.push({ id: "boost", label: "Boosted", kind: "backer", backer: "boost", withAmount: includeAmount });
  }

  for (const tone of restTones) {
    slides.push({ id: `tone-${tone.id}`, label: tone.label, kind: "tone", tone: tone.id });
  }

  return slides;
}

/**
 * Where the deck should open, given why the step was opened.
 *
 * Returns an INDEX rather than an id so the caller cannot land on a slide this
 * render does not have — a pledge card for a rally with no pledge, or a voter
 * card for a fan whose ordinal never resolved. An unknown id falls back to the
 * lead card, which is always present.
 */
export function initialSlideIndex(slides: ShareSlide[], initialCardId?: string | null): number {
  if (!initialCardId) return 0;
  // "pledge" is the family, not a slide: a caller that knows a pledge happened
  // opens on the lead pledge template without naming one, or on the first pledge
  // template this deck has when the lead was withheld (no cause to draw).
  const lead = slides.findIndex((slide) => slide.id === PLEDGE_LEAD_SLIDE_ID);
  const index =
    initialCardId === "pledge"
      ? lead >= 0
        ? lead
        : slides.findIndex((slide) => slide.kind === "pledge")
      : slides.findIndex((slide) => slide.id === initialCardId);
  return index >= 0 ? index : 0;
}

/**
 * Is the "Include the amount" control offered at all?
 *
 * Derived from the same facts rather than tracked beside them, so a plain vote
 * rally cannot render the control however its state was left. There is one
 * control for both families, because a fan who has done both is answering one
 * question about their own money.
 */
export function offersAmountToggle(facts: BackingFacts): boolean {
  return realAmount(facts.pledgeAmountCents) !== null || realAmount(facts.boostAmountCents) !== null;
}

/**
 * What the one amount control is called.
 *
 * ONE CONTROL, NOT TWO, and the label names whichever family is actually
 * present. Two checkboxes over one share message could be left disagreeing —
 * the amount on the card and absent from the text, or the reverse — and a fan
 * who has both pledged and boosted is answering a single question about their
 * own money, not two.
 */
export function amountToggleLabel(facts: BackingFacts): string {
  const pledged = realAmount(facts.pledgeAmountCents) !== null;
  const boosted = realAmount(facts.boostAmountCents) !== null;
  if (pledged && boosted) return "Include the amount";
  if (boosted) return "Include boost amount";
  return "Include pledge amount";
}

/** What a backer slide names in its alt text, so the preview says which card it is. */
export function shareSlideAlt(slide: ShareSlide): string {
  if (slide.kind === "tone") return `Your share card, ${slide.label.toLowerCase()} design`;
  if (slide.kind === "voter") {
    return `Your share card, showing that you are voter number ${slide.voterNumber}`;
  }
  if (slide.kind === "custom") {
    return `A share card for this nomination, design ${slide.slot}`;
  }
  if (slide.kind === "pledge") {
    const design = { cause: "your cause", figure: "the figure", pair: "the pair" }[slide.template];
    return slide.withAmount
      ? `Your pledge share card, ${design}, showing the amount`
      : `Your pledge share card, ${design}, without the amount`;
  }
  return slide.withAmount
    ? "Your boost share card, showing the amount"
    : "Your boost share card, without the amount";
}

/** The registry image a slide is, or null for an uploaded card (outside the registry). */
export function slideImage(slide: ShareSlide): ShareImageKey | null {
  switch (slide.kind) {
    case "tone":
      return TONE_IMAGES.find((t) => t.tone === slide.tone)?.image ?? null;
    case "voter":
      return "nomination.voter";
    case "pledge":
      if (slide.template === "cause") return slide.withAmount ? "nomination.pledge-cause" : "nomination.pledge-cause-quiet";
      return slide.template === "figure" ? "nomination.pledge-figure" : "nomination.pledge-pair";
    case "backer":
      return slide.withAmount ? "nomination.boost" : "nomination.boost-quiet";
    case "custom":
      return null;
  }
}

/**
 * The server request for a slide's stored image in one look, or null when there is none to ask
 * for: an uploaded card, a pairing with no page identity, a look the entry does not have, or a
 * fan card without the fan's profile slug (fan cards are keyed by it, and only its owner may ask).
 * Identities are slugs only (never an X handle, an id or an email).
 */
export function slideRequest(
  slide: ShareSlide,
  ref: ShareImageRef<"nomination"> | null,
  fanSlug: string | null | undefined,
  theme: ShareTheme,
): ShareImageRequest | null {
  const image = slideImage(slide);
  if (!image || !ref) return null;
  const entry = shareImageEntry(image);
  if (theme === "dark" && !entry.dark) return null;
  if (entry.scope !== "fan") return { ref, image, theme };
  const fan = cleanShareSubject(fanSlug);
  return fan ? { ref, image, theme, fan } : null;
}
