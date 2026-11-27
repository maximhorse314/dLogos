import { PLEDGE_ERRORS } from "@/lib/errors/pledging";
import type { BeneficiaryChosenBy } from "@/interfaces/pledge";

/**
 * EVERY FAN-FACING SENTENCE P5's EMBEDDED PLEDGE SURFACES SAY, IN ONE PLACE.
 *
 * `lib/pledging/copy.ts` is the DRY source for pledging's MECHANISM (D5). The Pledges section
 * and the rail card also say things a fan reads -- a gate's explanation, an empty state, a
 * button -- and those began life INLINE in the two components, with this module listing
 * TRANSCRIBED copies of them for the register net.
 *
 * THAT WAS THE WHOLE PROBLEM, and it was demonstrated rather than argued: a reviewer changed a
 * component's rendered string and its render assertion, left this file alone, and the register
 * suite stayed green. A net that polices a transcription polices the transcription, not the
 * product. The strings are exported HERE and the components IMPORT them, so there is one
 * origin and nothing to drift.
 *
 * WHY NOT IN `copy.ts` ITSELF. Same reason Track C keeps its own module: `copy.ts` is the
 * mechanism a legal artifact and six emails restate verbatim, and the consent builder imports
 * it. These are surface sentences. Same net, different module.
 *
 * The one exception is deliberate: sentences that state the MECHANISM
 * (`PLEDGE_CHARGE_CONDITION_SENTENCE`, `PLEDGE_REVOCATION_SENTENCE`, `HOW_PLEDGING_WORKS`,
 * `PLEDGE_NOT_DEDUCTIBLE_SENTENCE`) come from `copy.ts` and are policed there. They are not
 * re-listed below, because listing them twice would only make one violation report twice.
 */

/** The Pledges section's own strings. */
export const NOMINATION_PLEDGE_SECTION_COPY = {
  /**
   * THE HEADING NAMES WHAT THE MONEY IS FOR, not what the rows are.
   *
   * "Pledges" was a category label sitting over a column of money, and user testing found the
   * predictable consequence: a fan read the amount without reading a purpose, so the section
   * felt detached from the episode it exists to fund. The product owner supplied the intent
   * (2026-08-26); this wording is his approved grammatical tightening of it.
   *
   * The NAV PILL is unaffected and still reads "Pledges" -- it comes from the page's own
   * section map, not from here, and a pill is a place rather than a sentence.
   */
  title: "Pledges to make this episode happen",

  /**
   * THE SUBTITLE, WHICH NAMES THE DESTINATION (user testing, 2026-08-26).
   *
   * The section carried none. A tester's report was that it was "not obvious where the money is
   * going" and that the beneficiary read as a separate object from the dollar figure beside it,
   * so the heading now states the act and this states its recipient, before a fan reaches
   * either column.
   *
   * TWO FORMS, because a nomination with no beneficiary assigned must not be handed a sentence
   * with a hole in it. The organization is named where there is one to name, and the sentence
   * still works when there is not. An admin's `page_config` subtitle overrides both.
   */
  subtitle: "Backers can pledge money to show their support for this dialogue.",
  subtitleWithBeneficiary: (organizationName: string) =>
    `Backers can pledge money to ${organizationName} to show their support for this dialogue.`,

  /**
   * The connective under the figure, tying the total to the organization that receives it.
   *
   * Its own member rather than a composed sentence because the organization's name is INKED
   * differently inside the line, exactly as `pledgedByLead` is. One word, and it is the whole
   * copy of that row: the name beside it comes from the directory.
   */
  beneficiaryForLead: "for",

  emptyHeadline: "Be the founding pledge.",
  readFailed: "We could not load pledge totals right now. Refresh the page to try again.",
  /*
   * THE WAY TO THE FULL LIST, and it is now the only thing left of the ranked board.
   *
   * The board that sat under the card -- three rows, gold rings, amounts, a rank, a "You"
   * badge and a "First backer" badge -- is GONE. The hex stack and the recent-activity list
   * carry the social proof between them, and a second ranked list of the same people under
   * the same card was the section stating its own facts twice. This link moved to the foot
   * of that list; the strings the board carried went with it.
   */
  seeAllBackers: "See all backers",
  disclosureToggle: "How pledging works",
  cta: "Pledge",

  /**
   * AR-5: the beneficiary, when the nomination has one.
   *
   * ONE LINE, DELIBERATELY. The takeover's own beneficiary card carries the role, the EIN and
   * the website, because a fan there is a click from authorizing a charge and the consent
   * sentence names all three. A fan reading the page is owed the destination and nothing they
   * have to act on. "Released to" is the term (d7): never "we donate", never "raised for".
   */
  beneficiaryEyebrow: "Beneficiary",
  /*
   * The trust anchor, every.org's pattern: the registration and the number that proves it,
   * on the one row a sceptical fan looks for. `ein` arrives digits-only from the directory
   * and is hyphenated by the card, so this states rather than formats.
   *
   * WHAT USED TO SIT HERE. `beneficiaryLine` -- "Receives the earmarked portion if the
   * episode is confirmed." -- is gone from the card. The fact is the MECHANISM, and the
   * mechanism has one home: `HOW_PLEDGING_WORKS`, which the section's disclosure renders in
   * full. Saying it twice is how two surfaces end up describing one product differently,
   * which is the whole reason this module exists.
   */
  beneficiaryRegistration: (ein: string) => `Registered 501(c)(3) \u00b7 EIN ${ein}`,
  beneficiaryByShow: "Chosen by the show",
  /*
   * WHO PICKED THIS ORGANIZATION. `podcaster` is the show's own choice and says so;
   * everything else is dLogos staff choosing on a nomination's behalf, and "Chosen for this
   * nomination" named the scope while hiding the chooser — a fan reading it could not tell
   * whether the show endorsed the charity or we did.
   */
  beneficiaryByAdmin: "Chosen by dLogos",
  beneficiaryBySpeaker: "Chosen by the speaker",
  beneficiaryByFans: "Chosen by the fans",
  /** Two or three causes on one nomination: the fan picks one when pledging. */
  beneficiaryPickLead: "Your pledge goes to the cause you pick.",

  /* ── The ledger (2026-10-07) ─────────────────────────────────────────── */

  /** Two or three causes: the subtitle counts them; the ledger names them. */
  subtitleManyCauses: (count: number) =>
    `Backers can pledge money to one of ${count} causes to show their support for this dialogue.`,
  ledgerLabel: "Where your pledge goes",
  /** A cause the per-cause read found no pledges for. Never shown when that read failed. */
  causeFirst: "Be the first",
  causeBackers: (count: number) =>
    count === 1 ? "Pledged by 1 backer" : `Pledged by ${count.toLocaleString()} backers`,
  causeNoPledges: "No pledges to this cause yet.",
  latestPledgesLabel: "Latest pledges",
  /** The ledger's pause control: its name switches with what it will do (the WAI carousel pattern). */
  ledgerPause: "Pause the list",
  ledgerPlay: "Play the list",
  websiteLabel: "Website",
  /** The cause card's trigger and its sheet's name. */
  causeAbout: (name: string) => `About ${name}`,
  causeReadMore: "Read more",
  emptyLead: (nomineeName: string) =>
    `One pledge opens the board for ${nomineeName}.`,

  /**
   * The privacy line, from the MEASURED count of backers who chose not to be named. Never from
   * `unique_backers` minus the board's size: those are different populations and the difference
   * also contains named backers whose charge declined.
   */
  notShownByChoice: (count: number) =>
    count === 1
      ? "1 more backer is not shown by choice."
      : `${count} more backers are not shown by choice.`,

  /** Only when EVERY countable backer chose privacy, which an empty board does not prove. */
  allPrivate: (uniqueBackers: number) =>
    uniqueBackers === 1
      ? "This nomination's backer chose not to be named."
      : "Every backer on this nomination chose not to be named.",

  /** The total, which never appears without its backer count (D7). */
  pledgedByLead: "from",
  pledgedByTail: (nomineeName: string, backerCount: number) =>
    `${backerCount === 1 ? "backer" : "backers"} for ${nomineeName} on this show.`,

  yourPledge: (amountLabel: string) => `You pledged ${amountLabel}.`,

  /* ── The money column ─────────────────────────────────────────────────── */

  /**
   * D7's count, as its own phrase, because the redesign sets it beside the backer stack
   * rather than inside the sentence about the show. The total still never renders without it.
   */
  backerCountLabel: (count: number) =>
    `${count.toLocaleString()} ${count === 1 ? "backer" : "backers"}`,

  /**
   * THE PRIVATE TALLY IS COUNTED AND NEVER NAMED, and it is only ever appended -- a nomination
   * where nobody chose privacy says nothing at all rather than "0 private", which would invite
   * a fan to wonder who the zero is about.
   */
  privateBackerTail: (count: number) =>
    count === 1 ? "one private" : `${count.toLocaleString()} private`,

  /**
   * The next rung, from `getFOMOMilestone` -- the SAME helper every vote surface reads, so a
   * fan meets one ladder on the page rather than two that disagree.
   */
  nextGoalLine: (goalLabel: string) => `Next milestone at ${goalLabel}`,
  goalRemaining: (amountLabel: string) => `${amountLabel} to go`,
  /** The rail is a picture of two numbers, so its accessible name states both. */
  goalRailLabel: (pledgedLabel: string, goalLabel: string) =>
    `${pledgedLabel} of ${goalLabel} pledged`,

  /** The backer stack's accessible name. The hexes themselves carry the names and amounts. */
  backerStackLabel: "Backers by pledge amount",

  /**
   * THE RECENT-ACTIVITY LIST, which replaced a single cycling line.
   *
   * ONE VERB, AND ONLY THE PLEDGE ROW HAS IT. A pledge row states an act and its amount, so
   * it needs the word; a comment row is a person and what they said, and "voted" in front of
   * their sentence only pushes the sentence further from their name. The verb is stored apart
   * from the name and the amount because each part is INKED differently inside one row -- the
   * name in body ink, the amount in gold -- so the row cannot be one composed string the way
   * `yourPledge` is. Same split, same reason, as the rail card's `yourPledgeLead`.
   *
   * The list is real content rather than decoration: it scrolls on its own but every row is
   * readable at rest, so it is not `aria-hidden` the way the cycling line had to be. Only the
   * duplicated track the loop is built from is hidden, because it is the same rows twice.
   */
  recentActivityLabel: "Recent activity",
  recentPledgeVerb: "pledged",
  /*
   * The verb for a vote row, which only the EMPTY board renders.
   *
   * Before a nomination has a single pledge the right column was a headline, one line and
   * a great deal of paper. The room is not empty — people have voted and said why — so the
   * space carries that instead of nothing. Once pledges exist the money feed takes the
   * slot back, which is why this verb appears in one branch and not the other.
   */
  recentVoteVerb: "voted",
} as const;

/** The rail card's own strings. */
/**
 * The "Chosen by" label for one beneficiary. A name, when the caller has it, reads better
 * than the role ("Chosen by Lex Fridman"), so speaker and show take one; dLogos and the
 * fans have no name to give.
 */
export function beneficiaryChosenByLabel(
  chosenBy: BeneficiaryChosenBy,
  names: { speakerName?: string | null; showName?: string | null } = {}
): string {
  const s = NOMINATION_PLEDGE_SECTION_COPY;
  switch (chosenBy) {
    case "speaker":
      return names.speakerName?.trim() ? `Chosen by ${names.speakerName.trim()}` : s.beneficiaryBySpeaker;
    case "show":
      return names.showName?.trim() ? `Chosen by ${names.showName.trim()}` : s.beneficiaryByShow;
    case "fans":
      return s.beneficiaryByFans;
    default:
      return s.beneficiaryByAdmin;
  }
}

export const NOMINATION_PLEDGE_CARD_COPY = {
  labelPledged: "Pledged so far",
  /**
   * ONLY WHEN THE BOARD IS GENUINELY EMPTY. This label used to fork on whether the VIEWER had
   * pledged, so a nomination with five backers and $435 on it still invited every new reader to
   * "make the founding pledge" -- a false claim about a position that was taken weeks ago, on
   * the one card whose whole job is to state money honestly. It forks on the BACKER COUNT now,
   * which is the fact the sentence is about.
   */
  labelEmpty: "Make the founding pledge",
  /** Backers exist and this reader is not one of them yet. */
  labelSupport: "Show your support by pledging for this conversation",
  readFailed: "We could not load pledge totals right now.",
  ctaPledge: "Pledge",
  ctaChange: "Change your pledge",
  manageLink: "Manage or revoke your pledge",
  infoDialogTitle: "How pledging works",
  infoDialogTrigger: "How does pledging work?",
  backerCountLead: "from",
  backerCountTail: (backerCount: number) => (backerCount === 1 ? "backer" : "backers"),
  /**
   * The card's own pledged line is split because the amount and the rank are STYLED inside the
   * sentence, so it cannot be one string the way the section's `yourPledge` is. Split, not
   * inlined: the origin guard found this fragment sitting in the JSX and it was the one piece of
   * rendered copy the register net could not see.
   */
  yourPledgeLead: "You pledged",
  onTheBoard: "on the board",
} as const;

/**
 * THE SIGN-FORM RAIL AND THE VOTED CARD (AR-7, sign-card spec v2.3 + v3).
 *
 * These two cards are the same object in two states, so their strings are one object: the
 * backing row (Pledge, Boost) renders identically on both, and a label that read one way
 * before voting and another way after would be the drift this module exists to stop.
 *
 * WHY THESE LIVE IN THE *PLEDGE* COPY MODULE. It is the module the register net already
 * reads (`collectNominationPledgeCopy` is spread into `copyRegister.test.ts`'s `allCopy()`),
 * and the strings here are money strings: what a pledge costs a fan today, what a boost costs
 * them today, and where an earmark goes. A second module would be a second net.
 *
 * WHAT IS *NOT* HERE, stated because the broad claim would be false: the two cards also
 * render vote-card copy that predates this round ("Verified Votes", the votes tooltip, the
 * next-goal label). That copy is not pledging's register and is still inline in its
 * components, which is why the origin guard covers the two NEW components
 * (`NominationBackingRow`, `NominationBeneficiaryCard`) rather than the cards hosting them.
 * Bringing the older strings in is worth doing; claiming they are already in would tell the
 * next reader the net is wider than it is.
 */
export const NOMINATION_RAIL_COPY = {
  /**
   * v3(b): the verb is VOTE, not "sign". These are icon-only chips, so the label IS the
   * accessible name and the tooltip, and both come from here.
   */
  voteWithX: "Vote with X",
  voteWithGoogle: "Vote with Google",

  /** The backing row. Two words, two controls, one place. */
  pledgeLabel: "Pledge",
  boostLabel: "Boost",

  /**
   * The (i) inside each control is its OWN control, so it needs its own name.
   *
   * The tooltip opens from the ring alone, never from the button body, and a ring with no
   * accessible name would be an unlabelled second button inside a money control -- reachable
   * by keyboard and announced as nothing. "About" rather than "What is": the ring explains
   * the act, it does not perform it.
   */
  pledgeInfoLabel: "About pledging",
  boostInfoLabel: "About boosting",

  /**
   * THE PLEDGE TOOLTIP, IN TWO PARTS: what the act is for, then what it costs.
   *
   * Ankit supplied both sentences verbatim this round, so they are stored as authored
   * rather than composed from `PLEDGE_CHARGE_CONDITION_SHORT` the way the previous
   * version was. THAT IS A REAL TRADE-OFF AND IT IS WRITTEN DOWN RATHER THAN HIDDEN: the
   * mechanism half is now a second statement of the charge condition, so `copy.ts` and
   * this file can drift. What holds them together is the register net plus the two
   * assertions in `nominationBackingRow.test.tsx` -- the trigger is named "published"
   * (never "happens"), and the tooltip never claims the charge lands today. The one fact
   * the shared sentence carries and this one does not is the expiry window, which the
   * takeover's own consent text states in full before anyone authorizes anything.
   */
  pledgeTooltipPurpose:
    "Pledging is the strongest way to show you want this episode to happen.",
  /*
   * "published", not "confirmed". `lib/pledging/copy.ts` moved the fan-facing trigger to
   * the published episode, and this sentence sits on the same row as sentences built from
   * that module: two words for one trigger would read as two different conditions.
   */
  pledgeTooltipCharge:
    "You commit an amount now and are charged only if the episode is published.",

  /**
   * Boost's own sentence, and the reason the two controls sit side by side rather than
   * reading as variants of one thing: a boost buys promotion, a pledge backs the episode.
   * Deliberately not lifted from the live boost card's blurb, which says "100% of boost
   * funds" -- a percent sign the register bans outright (O1) -- and which is unpoliced
   * inline copy rather than a source.
   */
  boostTooltip:
    "Boosting promotes this nomination. It funds spreading the word on social media so more fans find it and vote.",

  /* ── The voted card (v3(c), v3.1) ──────────────────────────────────── */

  /** Rendered uppercase by the card's own class, stored readable so the net can read it. */
  nextStepEyebrow: "Take the next step",
  shareLabel: "Share",

  /**
   * v3.1: the confirmation sits on the next-goal row, and it names the fan's OWN ordinal.
   *
   * The ordinal is a real read (`signerStats.signature_number`, falling back to the signature
   * row the vote returned), and when neither answers it is 0. A "#0" or a guessed position is
   * a false claim about where someone stands on a public board, so the zero case renders the
   * fallback sentence instead of a number.
   */
  voterOrdinal: (ordinal: number) => `You are voter #${ordinal.toLocaleString()}`,
  voteConfirmedFallback: "Your vote is in.",

  /**
   * What the ordinal promises when it is also a control (item 29). The line reads as a
   * statement, so the affordance has to say where it goes rather than leaving a fan to
   * discover that their own position is clickable.
   */
  voterOrdinalShare: "Share a card with your voter number",

  /** The subtle secondary row: three icon-only ghost buttons, so these are their names. */
  recordVideo: "Record a video message",
  sayWhy: "Say why you voted",
  suggestTopics: "Suggest topics and questions",
} as const;

/**
 * The pledge tooltip: purpose, then cost. Derived from the two members above rather than
 * written a third time, so the register net sees the halves and the whole.
 */
export const NOMINATION_PLEDGE_TOOLTIP = `${NOMINATION_RAIL_COPY.pledgeTooltipPurpose} ${NOMINATION_RAIL_COPY.pledgeTooltipCharge}`;

/**
 * Hand every one of them to the register net in
 * `lib/pledging/__tests__/copyRegister.test.ts`.
 *
 * Enumerated from the exported objects rather than re-listed, so a string added to either
 * surface is policed the moment it exists -- the property a transcribed list could not have.
 */
export function collectNominationPledgeCopy(): Array<[string, string]> {
  const s = NOMINATION_PLEDGE_SECTION_COPY;
  const c = NOMINATION_PLEDGE_CARD_COPY;
  const r = NOMINATION_RAIL_COPY;

  const fromObject = (
    prefix: string,
    obj: Record<string, unknown>,
    calls: Record<string, string>
  ): Array<[string, string]> =>
    Object.entries(obj).flatMap(([key, value]): Array<[string, string]> => {
      if (typeof value === "string") return [[`${prefix}.${key}`, value]];
      // Every function member must have a rendering below, or its copy is unpoliced.
      const rendered = calls[key];
      if (rendered === undefined) {
        throw new Error(
          `collectNominationPledgeCopy: ${prefix}.${key} is a function with no rendering; add one so the register net can see its copy`
        );
      }
      return [[`${prefix}.${key}`, rendered]];
    });

  return [
    ...fromObject("section", s as unknown as Record<string, unknown>, {
      // Both branches of every plural, because the register rules apply to each.
      notShownByChoice: `${s.notShownByChoice(1)} ${s.notShownByChoice(3)}`,
      allPrivate: `${s.allPrivate(1)} ${s.allPrivate(4)}`,
      emptyLead: s.emptyLead("Ada Lovelace"),
      subtitleWithBeneficiary: s.subtitleWithBeneficiary("Girls Who Code"),
      pledgedByTail: `${s.pledgedByTail("Ada Lovelace", 1)} ${s.pledgedByTail("Ada Lovelace", 4)}`,
      yourPledge: s.yourPledge("$25"),
      beneficiaryRegistration: s.beneficiaryRegistration("82-3492182"),
      // Both branches of every plural, as above.
      backerCountLabel: `${s.backerCountLabel(1)} ${s.backerCountLabel(4)}`,
      privateBackerTail: `${s.privateBackerTail(1)} ${s.privateBackerTail(4)}`,
      nextGoalLine: s.nextGoalLine("$1,000"),
      goalRemaining: s.goalRemaining("$460"),
      goalRailLabel: s.goalRailLabel("$540", "$1,000"),
      subtitleManyCauses: s.subtitleManyCauses(3),
      causeBackers: `${s.causeBackers(1)} ${s.causeBackers(4)}`,
      causeAbout: s.causeAbout("Girls Who Code"),
    }),
    ...fromObject("card", c as unknown as Record<string, unknown>, {
      backerCountTail: `${c.backerCountTail(1)} ${c.backerCountTail(4)}`,
    }),
    ...fromObject("rail", r as unknown as Record<string, unknown>, {
      // An ordinary ordinal and one large enough to be thousands-separated, since the
      // separator is part of what renders.
      voterOrdinal: `${r.voterOrdinal(7)} ${r.voterOrdinal(12345)}`,
    }),
    // Derived rather than a member of the object above, so it is enumerated by hand.
    ["rail.pledgeTooltip", NOMINATION_PLEDGE_TOOLTIP],

    // P5's two refusals, whose `userMessage` a fan reads verbatim, so they are copy that
    // happens to live next to an HTTP status.
    ["errors.voteRequired", PLEDGE_ERRORS.pledge_vote_required.message],
    ["errors.nomineeRequired", PLEDGE_ERRORS.pledge_nominee_required.message],
  ];
}
