/**
 * THE one place pledging's mechanism is written down (D5).
 *
 * The tooltip, the hashed consent text, `pages/terms.tsx`, `pages/privacy.tsx` and
 * (P3) the receipt emails all import from here. Nothing restates these sentences
 * inline, because the whole point of the earmark model is that the fan, the consent
 * artifact and the legal pages describe the SAME mechanism in the same words. A second
 * copy is how a page ends up promising something the consent text does not authorize.
 *
 * Register is d7 (`docs/german-copy.md`): mechanism over mood, one term per concept
 * ("pledged" never "raised", "released to" never "we donate"), no em dashes, no
 * exclamation marks. Two further rules are enforced by
 * `__tests__/copyRegister.test.ts` and matter specifically here:
 *
 *  - NO PERCENTAGES (O1). `estimatePledgeFeeCents` is `max(50c, 5%)`, so on a $1
 *    pledge the fee is half the pledge and a flat "5%" is simply false. Every fee is
 *    stated as the computed dollar figure the fan is about to authorize.
 *  - NO DEDUCTIBILITY VOCABULARY. dLogos processes the payment as the backer's agent
 *    and is not the recipient of record, so it is in no position to characterise what
 *    anyone may deduct. That analysis is P8's, and it belongs to the charity.
 *  - THE CHARGE TRIGGER IS "PUBLISHED" (founder's ruling, 2026-08-19). Every fan-facing
 *    sentence in this module says the charge happens only if the EPISODE IS PUBLISHED.
 *    It is not a synonym swap: "confirmed" named an internal record (an admin marking
 *    the episode confirmed) that a fan has no way to observe, so the one thing the
 *    mechanism turns on was stated in a word only we could check. "Published" is the
 *    event the fan can see for themselves. The word "confirm" still appears here, and
 *    only for the FAN CONFIRMING THEIR OWN TERMS, which is a different act by a
 *    different party; `__tests__/copyRegister.test.ts` polices the distinction.
 *
 *    OPERATIONAL CONSEQUENCE, stated because the code does not enforce it: the trigger
 *    in the SYSTEM is still the admin episode-confirmation record. This copy is now a
 *    promise that confirmation tracks publication. See the same note in
 *    `docs/features/pledging/architecture.md`.
 */
/**
 * The standard expiry window, in days. LIVES HERE (the import-leaf of lib/pledging)
 * because the charge-condition copy interpolates it and shared.ts already imports
 * this module -- importing the other way was a cycle. shared.ts re-exports it, so
 * every existing consumer is untouched. The DB default (default_podcast_pledge_expires_at)
 * remains the per-row authority; S23 tracks the dual-source debt.
 */
export const PLEDGE_EXPIRY_WINDOW_DAYS = 90;

/** Where a fan is sent when something about their pledge needs a human. */
export const PLEDGE_CONTACT_EMAIL = "team@dlogos.xyz";

/**
 * Sender identity for the money tier (R8).
 *
 * Every one of the repo's twelve existing senders hardcodes its own
 * `no-reply@updates.dlogos.xyz`, with no shared constant. Money mail does not join that
 * list, for two reasons that are not style:
 *
 *  - A receipt that names `team@dlogos.xyz` as the place to ask about a charge, while
 *    arriving from an address that discards replies, contradicts itself in the same
 *    document. D9's mandatory admin-close notice makes that address reachable by
 *    obligation, not by courtesy.
 *  - Stripe's dispute-defense guidance favors a demonstrable reply path. A receipt is
 *    evidence, and evidence that a fan could have replied to is worth more than evidence
 *    they could not.
 *
 * The FROM stays the no-reply sending domain because that is what is verified with the
 * provider; the REPLY-TO is what makes the promise true.
 */
export const PLEDGE_FROM_ADDRESS = "dLogos <no-reply@updates.dlogos.xyz>";
export const PLEDGE_REPLY_TO_EMAIL = PLEDGE_CONTACT_EMAIL;

/**
 * Counsel's condition 5, in one sentence: dLogos is the agent, not the recipient.
 * The backer directs the earmarked portion; dLogos moves it.
 */
export const PLEDGE_AGENCY_SENTENCE =
  "dLogos processes this payment as your agent, not as the recipient of the earmarked portion you direct to the named organization.";

/** D6, in one sentence. The card is saved, so revocation costs the backer nothing. */
export const PLEDGE_REVOCATION_SENTENCE =
  "You can revoke this pledge in full any time before the episode is published, and nothing is charged.";

/**
 * The deductibility disclaimer (F5, provisional per O4 recommendation (b) and counsel's
 * phase-1 posture; Ankit may veto).
 *
 * Saying nothing was the riskier option. A fan who reads "earmarked contribution to a
 * named charity" and is told nothing else will reasonably assume a deduction, and dLogos
 * is the AGENT, not the recipient of record, so it is in no position to support that
 * assumption. Stating the absence is the honest phase-1 answer, and it is the same fact as
 * the agency sentence told from the fan's side. Whether donors can ever deduct is P8's
 * question, and it belongs to the charity.
 *
 * A constant, so the preimage, the flow's disclosure and `/terms` all assert against ONE
 * sentence rather than three paraphrases of a legal position.
 */
export const PLEDGE_NOT_DEDUCTIBLE_SENTENCE =
  "Pledges are not tax-deductible. dLogos is not a charity, and it directs your earmarked contribution as your agent.";

/**
 * The mechanism, for the "How pledging works" disclosure. Ordered as a fan meets it:
 * what happens now, what happens later, how to get out, where the money goes, and who
 * dLogos is in that chain.
 *
 * SHORTENED (P6 item 21), and the trim is a word count, not a fact count. Six points
 * became five by merging the agency statement with the identity disclosure, which are one
 * paragraph about the same relationship: dLogos moves the earmarked amount as the backer's
 * agent, and the organization receiving it is told who sent it. NOTHING WAS DROPPED —
 * every fact the six points carried is still stated, because each one is either counsel's
 * (agency, disclosure) or the answer to a question a fan will otherwise ask (is my card
 * charged, when, can I get out, what is the split). The register suite pins the whole set
 * by keyword, so a future trim that loses one fails rather than ships.
 *
 * Frozen because it is shared module state rendered by several surfaces.
 */
export const HOW_PLEDGING_WORKS: readonly string[] = Object.freeze([
  "Your card is saved now. Nothing is charged or held.",
  `You are charged only if the episode is published within ${PLEDGE_EXPIRY_WINDOW_DAYS} days of your pledge.`,
  "Revoke any time before that, and nothing is charged.",
  "Before you confirm you see the exact amount earmarked for the beneficiary and the dLogos platform fee.",
  "dLogos releases the earmarked amount as your agent, not as its recipient. Your name and amount are shared with the beneficiary for its records.",
]);

/**
 * The charge condition for a surface with room for a clause and no room for a date:
 * the in-app pledge-saved and pledge-extended notifications, and the confirmed-pledge
 * panel in the live flow.
 *
 * Hoisted (2026-08-19) because all three had TRANSCRIBED it, which is how all three
 * were still saying "confirmed" after the ruling and had to be found by grep rather
 * than by a failing test. They import it now, so the register net sees it.
 */
export const PLEDGE_NOTHING_CHARGED_UNTIL_SENTENCE =
  "Nothing is charged until the episode is published.";

/**
 * THE CHARGE CONDITION, in one sentence, for any surface with room for one.
 *
 * D5, and it arrives late for a reason worth recording: P5's Pledges section and rail card
 * each restated this fact in their own words, and a third copy sat in the section manifest's
 * `defaultSubtitle`. All three drifted the same way -- they said the episode "happens" and
 * dropped the window entirely.
 *
 * TWO TERMS ARE LOAD-BEARING HERE.
 *
 * "PUBLISHED", never "confirmed" and never "happens" (founder's ruling, 2026-08-19). This
 * module previously argued for "confirmed" on one-term-per-concept grounds, and that argument
 * is OVERRULED rather than merely outvoted: the term was right about the internal record and
 * wrong about the reader. A fan cannot observe an episode being confirmed, so the condition
 * their money turns on was stated in a word only dLogos could evaluate. "Happens" stays banned
 * for its original reason, which the ruling does not touch: it is vaguer than either term, and
 * an episode can happen with nothing published and nothing charged.
 *
 * "WITHIN 90 DAYS", BY THE FOUNDER'S RULING (2026-08-18): the window is NAMED rather than
 * pointed at. The number interpolates from PLEDGE_EXPIRY_WINDOW_DAYS -- the one TS source
 * (S23) -- so this copy cannot mint a second literal. Caveat that stands: a renewed or
 * custom-expiry pledge can carry a different per-row window; this sentence states the
 * standard window, and the pledge's own surfaces render its exact date.
 */
export const PLEDGE_CHARGE_CONDITION_SENTENCE =
  `Your card is saved now. You are charged once, only if the episode is published within ${PLEDGE_EXPIRY_WINDOW_DAYS} days of your pledge.`;

/**
 * The same fact, short enough for a section subheading.
 *
 * A separate constant rather than a truncation, because the full sentence does not fit a
 * subhead and a surface that trimmed it would drop the window term -- which is exactly the
 * drift this pair exists to stop.
 *
 * THE "Charged once," PREFIX IS GONE (P6 items 20/25/28). It was doing no work the rest of
 * the sentence did not already do: "only if the episode is confirmed" is the condition, and
 * a fan reading a conditional does not also need to be told the charge is singular before
 * they have been told it may not happen at all. The full
 * `PLEDGE_CHARGE_CONDITION_SENTENCE` still states it, and so does the consent clause, which
 * is where the singularity is an obligation rather than a subhead.
 */
export const PLEDGE_CHARGE_CONDITION_SHORT =
  `Charged only if the episode is published within ${PLEDGE_EXPIRY_WINDOW_DAYS} days of your pledge.`;

/**
 * D5's SYNDICATED qualifier: the charge condition short enough to ride an image
 * a stranger sees out of context (P6a U12, P6-R2).
 *
 * A THIRD constant rather than a truncation of either sentence above, for the
 * reason the pair above already exists: a surface that trimmed one would drop a
 * term, and the term it drops is always the conditional. Thirty characters is the
 * ceiling D5 sets for a share card, and `PLEDGE_CHARGE_CONDITION_SHORT` is 74.
 *
 * WHY "PUBLISHED" AND NOT "IF IT HAPPENS", which is what P6-R2's own example
 * says. The register net FORBIDS the "if it happens" family
 * (`copyRegister.test.ts`), and its docblock gives the reason: an episode can
 * happen with nothing published and nothing charged. So the ruling's example fails
 * the net the ruling puts it inside; the conditional is expressed in the PUBLISHED
 * vocabulary instead, which is the same term the mechanism sentences and the
 * consent text use. One term per concept (d7).
 *
 * It says "charged", present tense and impersonal, because the reader of a share
 * card is usually not the pledger -- "you are charged" would address the wrong
 * person.
 *
 * NEVER on a BOOST card. A boost is charged today, so this sentence would be
 * false there; `backerCardLines` gates it on the pledge kind and a test pins
 * that.
 */
export const PLEDGE_CHARGE_CONDITION_QUALIFIER = "Charged only if published.";

/** D5's ceiling for the syndicated qualifier, asserted beside the register rules. */
export const PLEDGE_QUALIFIER_MAX_CHARS = 30;

/**
 * The clause fragments the v2 consent preimage composes, in the order
 * `buildPledgeConsentText` composes them.
 *
 * They are functions rather than templates because every one of them interpolates a
 * fact about THIS pledge, and the hashed preimage is only worth having if those facts
 * are the operative ones. Each clause carries exactly one obligation so a reviewer can
 * read the consent text and point at which sentence authorizes what.
 */
export const PLEDGE_CONSENT_CLAUSES = {
  /** What the fan commits, in total. */
  total: (totalLabel: string) => `You pledge ${totalLabel} toward this episode.`,

  /**
   * Counsel's conditions 1 and 2 in one clause: the portion is earmarked AND the
   * backer is the one directing it. "You direct" is load-bearing, not decoration.
   */
  earmark: (earmarkLabel: string, organizationName: string) =>
    `You direct ${earmarkLabel} of that amount to ${organizationName} as an earmarked contribution.`,

  /** The fee gets its own authorized clause (D3), stated as dollars, never a rate. */
  fee: (feeLabel: string) =>
    `You authorize dLogos to retain ${feeLabel} of that amount as its platform fee.`,

  /**
   * The recipient, identified well enough to be the same organization later: legal
   * name plus EIN where we hold one.
   *
   * THE ASSIGNMENT UUID IS GONE from this sentence (founder's ruling, 2026-08-19).
   * It read as machine noise in the middle of a document a human is being asked to
   * agree to, and it was pinning the wrong thing: the recipient is a legal entity,
   * identified by name and EIN, not by which row of `nomination_beneficiaries`
   * happened to carry it. What it protected against is unchanged, because
   * `buildConsentRenderSnapshot` still stores `beneficiary_assignment_id` alongside
   * the hash, so an admin's later reassignment is still provable from the pledge row.
   * WHAT IS GIVEN UP, stated plainly: the hash no longer changes when the assignment
   * id changes ALONE, i.e. when the beneficiary is repointed at a different row
   * naming the same organization and EIN. That is not a redirection of anyone's
   * money, which is why it is an acceptable trade and why `consentV2.test.ts` now
   * pins the new behaviour by name rather than leaving it to be discovered.
   *
   * An unknown EIN is OMITTED rather than rendered as a placeholder: "EIN unknown"
   * inside a consent artifact reads as a fact about the charity.
   */
  beneficiary: (organizationName: string, ein: string | null | undefined) =>
    `The recipient for this nomination is ${organizationName}${ein ? `, EIN ${ein}` : ""}.`,

  /** The charge trigger and the outer date, which is what the hash pins (D6). */
  charge: (expiryLabel: string) =>
    `Your card is charged one time, and only if this episode is published on or before ${expiryLabel}.`,

  /**
   * The renewal ceiling. Stated inside the consent because the authorization the
   * backer gives is bounded: a window that could be extended indefinitely is not the
   * thing they agreed to.
   *
   * TWO SENTENCES, not one (2026-08-19). They are two separate limits -- you may renew
   * ONCE, and the whole thing dies at the ceiling -- and the single sentence they
   * replace made a reader carry both plus their anchor across one comma. The anchor is
   * kept, because a ceiling with no start date is not a ceiling.
   */
  renewal: (maxWindowDays: number = PLEDGE_MAX_TOTAL_WINDOW_DAYS) =>
    `You can renew that window once. No pledge stays open longer than ${maxWindowDays} days from the day you first confirm it.`,

  revocation: () => PLEDGE_REVOCATION_SENTENCE,

  agency: () => PLEDGE_AGENCY_SENTENCE,

  /** F5. See `PLEDGE_NOT_DEDUCTIBLE_SENTENCE` for why the consent says this out loud. */
  deductibility: () => PLEDGE_NOT_DEDUCTIBLE_SENTENCE,

  /**
   * O3. The toggle governs PUBLIC surfaces only. Disclosure to the receiving
   * organization is not optional (counsel's condition 4 needs donor identity to reach
   * the recipient of record), so both branches say so in the same breath as the
   * toggle rather than leaving a fan to infer that "anonymous" means anonymous to
   * everyone.
   */
  identity: (isPublic: boolean, organizationName: string) =>
    `${
      isPublic
        ? "Your name is shown on the public pledge list for this nomination."
        : "Your name is withheld from the public pledge list for this nomination."
    } Either way, your name and the amount are shared with ${organizationName} for its records.`,
} as const;

/**
 * The v2 preimage's SECTION HEADERS.
 *
 * `buildPledgeConsentText` used to join all ten `PLEDGE_CONSENT_CLAUSES` with a single
 * space into one paragraph. A fan reading it on the confirm step could not scan it: ten
 * facts, no visual break. These headers group the same ten clauses, unchanged, into a
 * few short sections so the artifact reads as a list rather than a wall of prose.
 *
 * THREE, NOT FIVE (founder's simplification ruling, 2026-08-19). Two of the five named
 * a group of ONE bullet, which is a heading that costs a line and earns nothing, and
 * five headings over nine bullets is a table of contents for a page you can already
 * see. The merges are ADJACENT ONLY, so clause order -- which is the hashed contract --
 * is untouched: revocation joins the charge group (it is a statement about when you are
 * NOT charged), and the identity disclosure joins agency and deductibility under a
 * heading that names both halves rather than hiding one.
 *
 * They carry no legal weight of their own. Every operative fact still lives in a clause
 * in `PLEDGE_CONSENT_CLAUSES` above; a header only names the group. That is also why
 * they are neutral labels rather than sentences: adding a claim here would be a fact
 * stated OUTSIDE the enumerated clauses, which is exactly the drift
 * `buildPledgeConsentText`'s own comment warns against.
 *
 * Keyed and ordered to match the clause groups `buildPledgeConsentText` composes:
 * earmark+fee+beneficiary, charge+renewal+revocation, agency+deductibility+identity.
 */
export const PLEDGE_CONSENT_SECTION_HEADERS = {
  whereItGoes: "Where the money goes:",
  whenCharged: "When you are charged:",
  whatDlogosIs: "What dLogos is, and what it shares:",
} as const;

/**
 * The outer bound on a pledge's life, including its one renewal (D6). Lives here
 * rather than in `shared.ts` only because the renewal clause above is its only
 * consumer today; `shared.ts` re-exports it so callers have one import site.
 */
export const PLEDGE_MAX_TOTAL_WINDOW_DAYS = 180;

/** D6: one renewal, then the pledge lapses. */
export const PLEDGE_RENEWAL_LIMIT = 1;

/**
 * When a backer is reminded that their window is closing (§6): 14, 7 and 2 days before
 * `expires_at`.
 *
 * ONE ARRAY, because it is simultaneously three things — the schedule the enqueue walks, the
 * suffix each reminder's idempotency key carries, and the number the email states out loud.
 * A second list anywhere is how a "2 days left" email ends up keyed `t3` or sent on the wrong
 * day, and neither would surface: the row inserts, the send succeeds, and the sentence is
 * simply false.
 *
 * ORDER IS PART OF THE CONTRACT (descending, furthest first). The enqueue writes rows in this
 * order and the tests read them positionally, so reversing it would silently swap which
 * reminder claims which deadline.
 */
export const PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS = [14, 7, 2] as const;

export type PledgeRenewalReminderOffsetDays =
  (typeof PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS)[number];

/**
 * The key suffix for a reminder offset, DERIVED from the number rather than tabulated
 * beside it.
 *
 * A lookup table would let the label and the schedule disagree; a derivation cannot. This is
 * the same reasoning `buildIdempotencyKey` applies to clocks: the key has to be a function of
 * the event, and here the event is "the reminder N days out".
 */
export function pledgeRenewalReminderOffsetLabel(offsetDays: number): string {
  return `t${offsetDays}`;
}

export function isPledgeRenewalReminderOffset(
  offsetDays: number
): offsetDays is PledgeRenewalReminderOffsetDays {
  return (PLEDGE_RENEWAL_REMINDER_OFFSET_DAYS as readonly number[]).includes(offsetDays);
}

/**
 * How long AFTER `expires_at` the lapse notice is dated, in days.
 *
 * Not zero, and the margin is the point. At exactly the deadline that row races two things that both
 * make its sentence false: an episode confirmed in the final seconds of the window (the pledge is
 * staged for charge, not lapsed) and the expiry sweeper, which is a scheduled display reconciler
 * rather than an instant. "Your window closed and nothing was charged" is the worst sentence in this
 * family to send early. Five minutes costs nothing and shrinks both races, and
 * `cancel_pending_pledge_reminders` retires the row inside that margin if the pledge ends any other
 * way.
 *
 * Expressed in days because that is the unit the scheduler works in; the sweeper's own exemption
 * permits any positive margin.
 */
export const PLEDGE_LAPSE_NOTICE_MARGIN_DAYS = 5 / (24 * 60);

/**
 * How long a declined conditional charge stays curable (§8.2).
 *
 * The window is `min(decline + 7 days, expires_at)` and the EARLIER date is what a fan is
 * told, because a grace period cannot outlive the authorization it is trying to use: the
 * consent authorizes a charge "on or before {expiry}", so a 7-day grace on a pledge with 2
 * days left would promise 5 days nobody agreed to. The arithmetic lives in
 * `lib/pledging/renewal.ts`; this is only the number.
 */
export const PLEDGE_DECLINE_GRACE_DAYS = 7;

/**
 * The receipt sentences (P3), here rather than in the renderers.
 *
 * Three reasons this lives in `copy.ts` and not next to the HTML it fills:
 *
 *  1. D5. A receipt that paraphrased the consent would be a second description of the
 *     same mechanism, and the pair a dispute reads would not agree. The clauses a receipt
 *     restates verbatim (`charge`, `revocation`, `agency`, `deductibility`) are taken from
 *     `PLEDGE_CONSENT_CLAUSES` by reference, so they are literally the affirmed sentences.
 *  2. The register tests in `__tests__/copyRegister.test.ts` already police this module for
 *     percentages, deductibility claims, em dashes and hype. Copy written in a renderer
 *     would be outside that net.
 *  3. PR #1682's receipt imported no shared strings at all, so its cancel-before-release
 *     promise never reached an email. Same failure mode, prevented structurally.
 *
 * Every money and date value arrives PRE-FORMATTED, from `formatConsentMoney` and
 * `formatConsentDate` (R7). These functions never format anything themselves, so a receipt
 * cannot state a different expiry date from the consent it cites.
 */
/**
 * The two sentences more than one document states, hoisted so they cannot be worded twice.
 *
 * `PLEDGE_BREAKDOWN_SENTENCE` is stated by the affirmation receipt, the renewal reminder, the
 * pre-charge notice and the charge receipt. `PLEDGE_NOTHING_CHARGED_SENTENCE` is stated by the
 * revocation confirmation, the lapse notice, the decline notice and the closure notice: those
 * four events differ in what CAUSED them and are identical in what they mean for the card, the
 * fee and the earmark. A backer who reads two of them and finds the same fact worded
 * differently has been given a reason to wonder which one is true.
 *
 * Both are past/conditional by construction. Neither can be made to assert that money moved.
 */
export const PLEDGE_BREAKDOWN_SENTENCE = (
  earmarkLabel: string,
  feeLabel: string,
  organizationName: string
) =>
  `Of that, ${earmarkLabel} is earmarked for ${organizationName} and ${feeLabel} is the dLogos platform fee.`;

export const PLEDGE_NOTHING_CHARGED_SENTENCE = (
  earmarkLabel: string,
  organizationName: string
) =>
  `Nothing was charged, no platform fee was taken, and the ${earmarkLabel} earmarked for ${organizationName} will not be released.`;

export const PLEDGE_RECEIPT_COPY = {
  affirmed: {
    /**
     * "recorded", never "confirmed". A pledge is not the thing being confirmed here:
     * the fan confirms TERMS, and the charge turns on the episode being PUBLISHED, so
     * a subject line calling the pledge "confirmed" would put a third meaning on the
     * word in the one document a fan keeps.
     */
    subject: (totalLabel: string, podcastName: string) =>
      `Your ${totalLabel} pledge to ${podcastName} is recorded`,

    headline: () => "Your pledge is recorded.",

    /** What was pledged, and toward what. */
    opening: (totalLabel: string, podcastName: string, nomineeName?: string | null) =>
      nomineeName
        ? `You pledged ${totalLabel} toward getting ${nomineeName} on ${podcastName}.`
        : `You pledged ${totalLabel} toward this episode of ${podcastName}.`,

    /**
     * D7's breakdown. Delegates to the shared sentence (see `breakdown` below): five
     * documents now state this split, and two spellings of one arithmetic fact is how a
     * receipt and a charge notice end up disagreeing about a fee.
     */
    breakdown: (earmarkLabel: string, feeLabel: string, organizationName: string) =>
      PLEDGE_BREAKDOWN_SENTENCE(earmarkLabel, feeLabel, organizationName),

    /** The strongest true statement about the fan's card today. */
    notChargedYet: () =>
      "Your card is saved and nothing has been charged. No amount is held on it.",

    /** Where to go, in the words of the thing they can do there. */
    manage: () => "You can review or revoke this pledge from your pledges page.",
  },

  revoked: {
    subject: (podcastName: string) => `Your pledge to ${podcastName} is revoked`,

    headline: () => "Your pledge is revoked.",

    opening: (totalLabel: string, podcastName: string, revokedOnLabel: string) =>
      `You revoked your ${totalLabel} pledge to ${podcastName} on ${revokedOnLabel}.`,

    /**
     * The three facts a revoked backer needs. Delegates to the shared sentence, because a
     * lapse and an admin closure end a pledge with exactly the same three consequences and
     * a backer reading two of these documents must not find them worded differently.
     */
    consequence: (earmarkLabel: string, organizationName: string) =>
      PLEDGE_NOTHING_CHARGED_SENTENCE(earmarkLabel, organizationName),

    /**
     * NOT "your card has been removed". Revocation ends the authorization for THIS pledge;
     * it does not detach a payment method from the customer, and saying otherwise would be
     * a false statement about the fan's stored card.
     */
    noFurtherCharge: () => "No charge can be made for this pledge from now on.",

    startAgain: () => "You can start a new pledge for this nomination at any time.",
  },

  /**
   * THE RENEWAL REMINDER (§6), and it states NO RELATIVE TIME anywhere. That is the sharpest
   * copy decision in this phase, so the reasoning is here rather than in a commit message.
   *
   * The three reminders are dormant outbox rows: their content is rendered and frozen at
   * affirmation, up to 90 days before they send. The row's `next_attempt_at` decides WHEN it
   * sends, and that moment can slip — a retry backs off, the drainer can be down, a settings
   * pause holds the queue. "Your pledge closes in 2 days" arriving four days late is a false
   * statement about money, and it is false in the direction that costs a backer their window.
   * The absolute date cannot drift, so the date is the only thing these sentences state, and
   * all three reminders therefore share ONE wording. That is also why there is one
   * `pledge_renewal_reminder` kind rather than three: the offset is a property of the
   * schedule, not of the document.
   *
   * R3's rule, and it is the other reason this copy is short: it NEVER says anything about
   * the card having stopped working. No pre-flight check on a saved card exists (the 50c
   * minimum bars a probe charge and a SetupIntent exposes no off-session signal), so any
   * sentence implying the card failed would be a claim nobody has checked. Updating a card is
   * offered elsewhere as an ordinary action, never here as a remedy for an unobserved failure.
   */
  renewalReminder: {
    subject: (podcastName: string, expiryLabel: string) =>
      `Your pledge to ${podcastName} stays open until ${expiryLabel}`,

    headline: () => "Your pledge window is closing.",

    opening: (totalLabel: string, podcastName: string, expiryLabel: string) =>
      `Your ${totalLabel} pledge to ${podcastName} stays open until ${expiryLabel}.`,

    /** The strongest true statement about their card, restated because 90 days is a long time. */
    notChargedYet: () =>
      "Nothing has been charged, and no amount is held on your card.",

    /** What the deadline means, in the mechanism's own terms. */
    ifNotPublished: (expiryLabel: string) =>
      `If the episode is not published on or before ${expiryLabel}, this pledge lapses and nothing is charged.`,

    /**
     * The renewal offer, with NO new date in it. The renewed deadline is
     * `LEAST(now + 90 days, first affirmation + 180 days)`, computed at the moment the fan
     * confirms, so a date frozen into this row months earlier would be wrong for every
     * renewal that does not happen on the day the reminder sends. The confirm screen states
     * the resulting date from the row (S23).
     */
    renewOffer: () =>
      "You can renew this pledge once, from your pledges page, to keep it open longer.",

    revokeOffer: () => "You can also revoke it there, and nothing is charged.",
  },

  /**
   * THE LAPSE NOTICE. Its whole job is to state that nothing was charged, because a backer
   * who saved a card 90 days ago and hears nothing has no way to know that.
   */
  expired: {
    subject: (podcastName: string) => `Your pledge to ${podcastName} has lapsed`,

    headline: () => "Your pledge window has closed.",

    opening: (totalLabel: string, podcastName: string, expiryLabel: string) =>
      `Your ${totalLabel} pledge to ${podcastName} stayed open until ${expiryLabel}, and the episode was not published in that window.`,

    consequence: (earmarkLabel: string, organizationName: string) =>
      PLEDGE_NOTHING_CHARGED_SENTENCE(earmarkLabel, organizationName),

    noFurtherCharge: () => "No charge can be made for this pledge from now on.",

    startAgain: () => "You can start a new pledge for this nomination at any time.",
  },

  /**
   * THE PRE-CHARGE NOTICE (§8.2), and it promises no timing.
   *
   * The condition the pledge named has been met, so this document says that and restates what
   * the pledge authorizes. What it must NOT do is name a day or say "shortly": charging is off
   * platform-wide (R7) and the claim refuses at its kill-switch, so a scheduled-sounding
   * promise would be false for as long as that stays true, which is a decision no fan can
   * see. Naming the receipt instead is a promise that holds whenever charging is enabled.
   *
   * It also does NOT restate the revocation right. Revocation runs until the episode is
   * confirmed (D6), and confirmation is the event this email announces, so offering it here
   * would offer something the routes correctly refuse.
   */
  preChargeNotice: {
    subject: (podcastName: string) => `The episode for your ${podcastName} pledge is published`,

    headline: () => "The episode is published.",

    opening: (podcastName: string, nomineeName?: string | null) =>
      nomineeName
        ? `${nomineeName} on ${podcastName} is published, which is the condition your pledge named.`
        : `The episode you pledged toward on ${podcastName} is published, which is the condition your pledge named.`,

    authorizes: (totalLabel: string) =>
      `Your pledge authorizes one charge of ${totalLabel} on the card you saved.`,

    breakdown: (earmarkLabel: string, feeLabel: string, organizationName: string) =>
      PLEDGE_BREAKDOWN_SENTENCE(earmarkLabel, feeLabel, organizationName),

    /** A promise about a document, not about a date. */
    receiptToCome: () => "We will email you a receipt when the charge is made.",
  },

  /** THE CHARGE RECEIPT. The one document in this family where money has moved. */
  chargeSucceeded: {
    subject: (totalLabel: string, podcastName: string) =>
      `Your ${totalLabel} pledge to ${podcastName} is charged`,

    headline: () => "Your pledge is charged.",

    opening: (totalLabel: string, podcastName: string, chargedOnLabel: string) =>
      `Your card was charged ${totalLabel} for your pledge to ${podcastName} on ${chargedOnLabel}.`,

    breakdown: (earmarkLabel: string, feeLabel: string, organizationName: string) =>
      PLEDGE_BREAKDOWN_SENTENCE(earmarkLabel, feeLabel, organizationName),

    /**
     * PRESENT-SIMPLE, describing the mechanism, never past-perfect claiming the remittance is
     * done. Custody and remittance are P7, so the earmarked portion has reached nobody at the
     * moment this sends. The wording matches `HOW_PLEDGING_WORKS`, which is where a fan first
     * read it.
     */
    release: (earmarkLabel: string, organizationName: string) =>
      `dLogos releases the ${earmarkLabel} earmarked portion to ${organizationName} and acts as your agent, not as its recipient.`,

    keepThis: () => "This email is your receipt for that charge.",
  },

  /**
   * THE DECLINE NOTICE (§8.2's grace period).
   *
   * Two things it deliberately does not do. It does not say WHY the charge failed: the decline
   * code is an issuer's, we often cannot interpret it, and telling a fan the wrong reason
   * sends them to argue with the wrong party. And it does not compute its own deadline: the
   * curable window is the EARLIER of the grace end and `expires_at`, taken from the row, so
   * this copy states a date it was handed.
   */
  chargeFailed: {
    subject: (podcastName: string) => `Your pledge to ${podcastName} could not be charged`,

    headline: () => "Your pledge could not be charged.",

    opening: (totalLabel: string, podcastName: string, declinedOnLabel: string) =>
      `We tried to charge ${totalLabel} for your pledge to ${podcastName} on ${declinedOnLabel}, and the charge did not go through.`,

    nothingTaken: () => "Nothing was charged, and no platform fee was taken.",

    /**
     * I10, REVERTED AS PROMISED (P5-R10). The history stays because it is the shape of an honest
     * downgrade and its repayment.
     *
     * This sentence originally read "You can update your card from your pledges page", and `/pledges`
     * had no card affordance at all: `POST /api/v2/pledges/[id]/update-card` had zero callers
     * repo-wide. P4 downgraded it to ask the fan to reply, which reaches the address the footer already
     * carries and is a thing that actually happens, and left the note: "WHEN P5 SHIPS THE SURFACE,
     * this sentence goes back to naming the page."
     *
     * P5 shipped it. `/pledges/[id]/update-card` mounts a Stripe SetupIntent form, writes no new
     * consent, charges nothing, and is gated on `pledge_saving_enabled` so a fan meets a real sentence
     * rather than a dead form while saving is paused. The reply offer STAYS as the second option: an
     * operator can still replace the card, and keeping it costs one clause and covers a fan who cannot
     * use the link.
     */
    cure: (deadlineLabel: string) =>
      `Put a new card on file from your pledges page on or before ${deadlineLabel} and we will try the charge once more. You can also reply to this email and we will help.`,

    ifNotCured: (deadlineLabel: string) =>
      `If it is not updated by ${deadlineLabel}, this pledge closes and nothing is charged.`,
  },

  /**
   * THE CLOSURE NOTICE (D9's mandatory email, R1's revoke-all).
   *
   * ONE DOCUMENT SAYING BOTH THINGS. R1 revokes every open pledge on a closed nomination, so a
   * backer needs the closure and the revocation in the same breath: two emails about one event
   * reads as a mistake, and the closure alone would leave them wondering about their card. The
   * ordinary revocation receipt is therefore suppressed on this path.
   *
   * D9 requires a named human contact, which `contact()` supplies from
   * `PLEDGE_CONTACT_EMAIL`. The reason is ADMIN-SUPPLIED free text and reaches the fan
   * verbatim through the layout's escaper.
   */
  pledgingClosed: {
    subject: (podcastName: string) => `Pledging for your ${podcastName} pledge is closed`,

    headline: () => "Pledging for this nomination is closed.",

    opening: (podcastName: string, nomineeName?: string | null) =>
      nomineeName
        ? `dLogos has closed pledging for ${nomineeName} on ${podcastName}.`
        : `dLogos has closed pledging for this nomination on ${podcastName}.`,

    revoked: (totalLabel: string) =>
      `Your ${totalLabel} pledge is revoked as part of that closure.`,

    consequence: (earmarkLabel: string, organizationName: string) =>
      PLEDGE_NOTHING_CHARGED_SENTENCE(earmarkLabel, organizationName),

    /** Rendered only when an admin gave one. An absent reason prints no sentence at all. */
    reason: (reason: string) => `The reason recorded for the closure is: ${reason}`,

    noFurtherCharge: () => "No charge can be made for this pledge from now on.",
  },

  /** Every one of these documents ends here, so a fan never has to hunt for who to ask. */
  contact: () => `Questions about this pledge go to ${PLEDGE_CONTACT_EMAIL}.`,
} as const;
