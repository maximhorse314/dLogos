import { NotificationType } from "interfaces/notification";
import type {
  BoostNotificationMetadata,
  EpisodeCommentReplyMetadata,
  NominationMilestoneMetadata,
  NominationSignedMetadata,
  NotificationAssets,
  NotificationRow,
  PledgeNotificationMetadata,
} from "interfaces/notification";
import { formatCents } from "@/lib/pledging/shared";
import { PLEDGE_NOTHING_CHARGED_UNTIL_SENTENCE } from "@/lib/pledging/copy";
import { BOOST_TAKEOVER_COPY } from "@/lib/nominate/boostLogic";
import { pledgeDeepLinkHref } from "@/lib/pledges/deepLink";

/**
 * What the right rail renders. `cents` for money, `label` for anything else that
 * belongs in that column (a milestone's vote count), never both.
 */
export interface RenderedAmount {
  cents?: number;
  label?: string;
  /**
   * `struck` is the terminal states, where the figure is a record of an amount
   * that no longer stands. It is a presentation flag, not a claim: the sentence
   * still says "Nothing was charged" in words.
   */
  tone: "gold" | "sky" | "violet" | "muted-struck";
}

/** The inline control on a row that names a task rather than reporting a fact. */
export interface RenderedAction {
  label: string;
  href: string;
}

/**
 * WHY THIS GREW PARTS RATHER THAN A SECOND FORMATTER.
 *
 * The rich row shows the sentence in three places at once: a lead line, a muted
 * mechanism line under it, and a figure in the right rail. The obvious way to
 * build that is a second function beside `renderCopy` that returns the pieces —
 * and it is the wrong way, because it makes two sources for one claim. That is
 * exactly the shape of the bug the 2026-08-19 vocabulary sweep had to fix by
 * grep: three surfaces had each transcribed the charge-condition sentence, so
 * all three were still wrong after the ruling.
 *
 * So the parts are the source and `title` is DERIVED from them (`lead` + a
 * space + `detail`). One branch per type, one set of strings, and the one-line
 * sentence a screen reader or any non-rich surface renders cannot drift from the
 * row, because it is made of the row.
 */
export interface RenderedCopy {
  /**
   * The complete, self-sufficient sentence. Derived, never authored: it is the
   * row's accessible name and what a caller that renders one line should use.
   */
  title: string;
  href: string | null;
  /** The row's title line. */
  lead: string;
  /** The muted second line: the mechanism, or the quoted excerpt. */
  detail: string | null;
  /**
   * The substring of `lead` the row renders bold — the subject's name. Null when
   * the row has no resolvable subject, in which case nothing is emphasised
   * rather than the wrong thing being emphasised.
   */
  emphasis: string | null;
  amount: RenderedAmount | null;
  action: RenderedAction | null;
}

function safeMeta<T>(n: NotificationRow): T | null {
  if (!n.metadata || typeof n.metadata !== "object") return null;
  return n.metadata as unknown as T;
}

/** `lead` and `detail` are the source; the sentence is what they add up to. */
function copy(parts: Omit<RenderedCopy, "title">): RenderedCopy {
  return {
    ...parts,
    title: [parts.lead, parts.detail].filter(Boolean).join(" "),
  };
}

/**
 * A HANDLE THAT IS NOT THERE IS NOT A NAME.
 *
 * `nomination_signatures.x_handle` became nullable when X-less nominees landed
 * (20260610100003) and `nominee_profile_id` became the identity — but the
 * notification trigger still looks the nominee up BY handle, so an X-less
 * nominee writes `x_handle: null` and `guest_name: null`. The old
 * `` `@${meta.x_handle}` `` fallback rendered that as the literal "@null", over a
 * link to `/guests/null`.
 *
 * Returning null here is what lets the caller say something true instead. The
 * vote trigger now resolves the name by `nominee_profile_id` (BLD-2483), so this
 * is left for older rows and milestones, which still key on the handle.
 */
function guestLabel(meta: { guest_name: string | null; x_handle: string | null }): string | null {
  const name = meta.guest_name?.trim();
  if (name && name.length > 0) return name;
  const handle = usableHandle(meta.x_handle);
  return handle ? `@${handle}` : null;
}

/**
 * `"null"`, the four-character string, is what a JSON metadata write produces
 * for a null handle on some of these paths, so it is checked as well as the real
 * null. Either way the row must not link to it.
 */
function usableSegment(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed || trimmed === "null" || trimmed === "undefined") return null;
  return trimmed;
}

/** The handle half, named for what it is at the call sites that read a handle. */
const usableHandle = usableSegment;

function podcastLabel(meta: { podcast_name: string; podcast_slug: string }): string {
  const name = meta.podcast_name?.trim();
  return name && name.length > 0 ? name : meta.podcast_slug;
}

/**
 * The nomination page, or the show's page when the nominee cannot be addressed.
 *
 * NO HREF THIS FUNCTION RETURNS MAY CONTAIN "null". A slug from enrichment wins
 * (it is the canonical guest segment and skips the handle redirect); the handle
 * is the legacy fallback; the podcast page is the honest last resort, because a
 * row about a nomination on a show still has a real place to land.
 */
function nominationHref(
  meta: { podcast_slug: string; x_handle?: string | null },
  assets?: NotificationAssets | null
): string {
  // BOTH candidates go through the same guard. The slug used to be trusted
  // directly, which meant a metadata write producing the STRING "null" rebuilt
  // the exact link this function exists to prevent (found by mutation-testing).
  const segment = usableSegment(assets?.nominee_slug) || usableSegment(meta.x_handle);
  return segment
    ? `/podcasts/${meta.podcast_slug}/guests/${segment}`
    : `/podcasts/${meta.podcast_slug}`;
}

/**
 * Deep link to the backer's own dashboard, preselecting the pledge in question.
 * The param name lives in `components/pledges/deepLink.ts` with the code that
 * READS it, so the two ends cannot be renamed apart.
 */
function pledgeHref(meta: PledgeNotificationMetadata): string {
  return pledgeDeepLinkHref(meta.pledge_id);
}

function pledgeSubject(meta: { nominee_name: string | null; podcast_name: string; podcast_slug: string }): string {
  const nominee = meta.nominee_name?.trim();
  const show = meta.podcast_name?.trim() || meta.podcast_slug;
  return nominee && nominee.length > 0 ? `${nominee} on ${show}` : show;
}

/** The bolded half of a pledge subject: the person, when there is one. */
function pledgeEmphasis(meta: { nominee_name: string | null }): string | null {
  const nominee = meta.nominee_name?.trim();
  return nominee && nominee.length > 0 ? nominee : null;
}

function goldAmount(cents: number): RenderedAmount {
  return { cents, tone: "gold" };
}

/** A figure that no longer stands. The words still carry the fact. */
function struckAmount(cents: number): RenderedAmount {
  return { cents, tone: "muted-struck" };
}

/**
 * The ONE type-keyed dispatch in the notification surface: it decides both the
 * copy and whether the row is clickable, so a type that lands here without a
 * branch renders as an unclickable "Notification".
 *
 * That is exactly what used to happen. This was an if-chain with a fall-through
 * `return { title: n.message ?? "Notification", href: null }`, and because every
 * writer sets `message: null`, a half-added type rendered a dead row saying
 * "Notification" with `tsc` reporting nothing at all.
 *
 * It is a `switch` over the enum with a `never` guard now, so the compiler
 * refuses a new `NotificationType` member that nobody wrote copy for. The three
 * legacy values get explicit branches rather than sharing a default, because a
 * default is precisely the hole this closes. `renderCopy.test.ts` covers the
 * runtime half (a value arriving from the DB that is not in the enum at all).
 *
 * `assets` is OPTIONAL and only ever improves a link. Every branch answers
 * correctly without it, because a row can reach this function un-enriched (a
 * fixture, a caller that skipped the read path) and an href that depends on a
 * join is an href that can vanish.
 */
export function renderCopy(n: NotificationRow, assets?: NotificationAssets | null): RenderedCopy {
  switch (n.type) {
    case NotificationType.NOMINATION_SIGNED: {
      const meta = safeMeta<NominationSignedMetadata>(n);
      if (!meta) {
        return copy({ lead: "Your vote was recorded.", detail: null, emphasis: null, amount: null, action: null, href: null });
      }
      const guest = guestLabel(meta);
      return copy({
        // No guest resolves on an X-less nominee (see `guestLabel`). The show is
        // the true half of the sentence, so the row states that and links there.
        lead: guest
          ? `You voted for ${guest} on ${podcastLabel(meta)}.`
          : `You voted on ${podcastLabel(meta)}.`,
        detail: null,
        emphasis: guest,
        amount: null,
        action: null,
        href: nominationHref(meta, assets),
      });
    }
    case NotificationType.NOMINATION_MILESTONE: {
      const meta = safeMeta<NominationMilestoneMetadata>(n);
      if (!meta) {
        return copy({
          lead: "A nomination you voted on hit a milestone.",
          detail: null,
          emphasis: null,
          amount: null,
          action: null,
          href: null,
        });
      }
      const guest = guestLabel(meta);
      return copy({
        /**
         * THE EXCLAMATION MARK IS GONE (2026-08-19). It shipped and survived
         * because the d7 assertion in `renderCopy.test.ts` sat inside the pledge
         * describe block and never saw this branch. The register net covers every
         * live type now, so it cannot come back quietly.
         */
        lead: guest
          ? `${guest} just hit ${meta.threshold} votes on ${podcastLabel(meta)}.`
          : `A nomination you voted on just hit ${meta.threshold} votes on ${podcastLabel(meta)}.`,
        detail: null,
        emphasis: guest,
        // The count is this row's figure, so it rides the rail where a money row
        // puts its amount. It is a real number from the metadata, not a rank.
        amount: { label: `${meta.threshold} votes`, tone: "violet" },
        action: null,
        href: nominationHref(meta, assets),
      });
    }
    case NotificationType.EPISODE_COMMENT_REPLY: {
      const meta = safeMeta<EpisodeCommentReplyMetadata>(n);
      if (!meta) {
        return copy({ lead: "Someone replied to your comment.", detail: null, emphasis: null, amount: null, action: null, href: null });
      }
      const replier = meta.replier_name?.trim() || null;
      const excerpt = meta.comment_excerpt?.trim();
      return copy({
        lead: `${replier ?? "Someone"} replied to your comment on ${meta.episode_title}.`,
        // The excerpt is the parent comment, quoted so it reads as someone's
        // words rather than as our sentence continuing.
        detail: excerpt ? `“${excerpt}”` : null,
        emphasis: replier,
        amount: null,
        action: null,
        href: `/podcasts/${meta.podcast_slug}/episodes/${meta.episode_slug}#discussion`,
      });
    }
    /**
     * Both pledge branches state the charge condition in the row itself. At P3
     * charging is dark and no money has moved, so a bare "You pledged $25" beside
     * a dollar figure would read as a completed transfer.
     *
     * THE CONDITION IS IMPORTED, not typed out (2026-08-19). Both rows had their own
     * copy of the sentence, which is why both were still saying "confirmed" after the
     * founder's published ruling and had to be found by grep. Importing puts them
     * inside the register net that would otherwise have caught it.
     *
     * IT IS NOW THE `detail` LINE, which is the whole structural change here: the
     * split is at the sentence boundary that already existed, so nothing is
     * reworded and the derived `title` is byte-identical to what shipped.
     */
    case NotificationType.PLEDGE_AFFIRMED: {
      const meta = safeMeta<PledgeNotificationMetadata>(n);
      if (!meta) {
        return copy({
          lead: "Your pledge is recorded.",
          detail: "Nothing is charged yet.",
          emphasis: null,
          amount: null,
          action: null,
          href: "/pledges",
        });
      }
      return copy({
        lead: `You pledged ${formatCents(meta.total_amount_cents)} for ${pledgeSubject(meta)}.`,
        detail: PLEDGE_NOTHING_CHARGED_UNTIL_SENTENCE,
        emphasis: pledgeEmphasis(meta),
        amount: goldAmount(meta.total_amount_cents),
        action: null,
        href: pledgeHref(meta),
      });
    }
    case NotificationType.PLEDGE_REVOKED: {
      const meta = safeMeta<PledgeNotificationMetadata>(n);
      if (!meta) {
        return copy({
          lead: "Your pledge is revoked.",
          detail: "Nothing was charged.",
          emphasis: null,
          amount: null,
          action: null,
          href: "/pledges",
        });
      }
      return copy({
        lead: `You revoked your ${formatCents(meta.total_amount_cents)} pledge for ${pledgeSubject(meta)}.`,
        detail: "Nothing was charged.",
        emphasis: pledgeEmphasis(meta),
        amount: struckAmount(meta.total_amount_cents),
        action: null,
        href: pledgeHref(meta),
      });
    }
    /**
     * P4's lifecycle rows. Every one states what happened to the CARD, because that is the
     * question a money notification raises and leaving it unanswered is what sends a fan to
     * support. The two ACTIONABLE ones say what to do in the row itself, rather than making a
     * reader open the page to find out whether they need to.
     */
    case NotificationType.PLEDGE_RENEWED: {
      const meta = safeMeta<PledgeNotificationMetadata>(n);
      if (!meta) {
        return copy({
          lead: "Your pledge window is extended.",
          detail: "Nothing is charged yet.",
          emphasis: null,
          amount: null,
          action: null,
          href: "/pledges",
        });
      }
      return copy({
        lead: `You extended your ${formatCents(meta.total_amount_cents)} pledge for ${pledgeSubject(meta)}.`,
        detail: PLEDGE_NOTHING_CHARGED_UNTIL_SENTENCE,
        emphasis: pledgeEmphasis(meta),
        amount: goldAmount(meta.total_amount_cents),
        action: null,
        href: pledgeHref(meta),
      });
    }
    /**
     * The one row in this family where money HAS moved, so the one that may say so. It still does
     * not claim the earmarked portion reached the charity: remittance is P7.
     */
    case NotificationType.PLEDGE_CHARGED: {
      const meta = safeMeta<PledgeNotificationMetadata>(n);
      if (!meta) {
        return copy({ lead: "Your pledge is charged.", detail: null, emphasis: null, amount: null, action: null, href: "/pledges" });
      }
      return copy({
        lead: `Your ${formatCents(meta.total_amount_cents)} pledge for ${pledgeSubject(meta)} is charged.`,
        detail: null,
        emphasis: pledgeEmphasis(meta),
        amount: goldAmount(meta.total_amount_cents),
        action: null,
        href: pledgeHref(meta),
      });
    }
    /**
     * ACTIONABLE, and it names no cause: the decline code belongs to an issuer, we frequently
     * cannot interpret it, and a wrong reason sends a fan to argue with the wrong party. The cure
     * deadline lives on the pledge page, read from the row (S23), rather than in a title that
     * cannot be updated after it is written.
     *
     * THE OFFER IS TRUE NOW (P5-R10). This row said "you can update your card" while linking to
     * `/pledges`, where they could not: `update-card` had no client surface at all. It links straight
     * to the card form now, and it is the ONE notification in this family whose href is not the
     * dashboard — deliberately, because it is the only one that names a task rather than reporting a
     * fact. The rich row therefore also carries that task as a BUTTON, which is the same
     * destination stated twice on purpose: the row is scannable, and the task is not hidden
     * behind knowing the whole row is clickable.
     */
    case NotificationType.PLEDGE_CHARGE_FAILED: {
      const meta = safeMeta<PledgeNotificationMetadata>(n);
      if (!meta) {
        return copy({
          lead: "Your pledge could not be charged.",
          detail: "Nothing was charged.",
          emphasis: null,
          amount: null,
          action: null,
          href: "/pledges",
        });
      }
      const updateCardHref = `/pledges/${meta.pledge_id}/update-card`;
      return copy({
        lead: `Your ${formatCents(meta.total_amount_cents)} pledge for ${pledgeSubject(meta)} could not be charged.`,
        detail: "Nothing was charged, and you can put a new card on file.",
        emphasis: pledgeEmphasis(meta),
        amount: goldAmount(meta.total_amount_cents),
        action: { label: "Update card", href: updateCardHref },
        href: updateCardHref,
      });
    }
    /** R3. States what is needed, never that the card failed, because nobody has checked that. */
    case NotificationType.PLEDGE_REAFFIRMATION_REQUIRED: {
      const meta = safeMeta<PledgeNotificationMetadata>(n);
      if (!meta) {
        return copy({
          lead: "Your pledge needs you to confirm its terms again.",
          detail: null,
          emphasis: null,
          amount: null,
          action: null,
          href: "/pledges",
        });
      }
      const href = pledgeHref(meta);
      return copy({
        lead: `Your card details changed, so your ${formatCents(meta.total_amount_cents)} pledge for ${pledgeSubject(meta)} needs confirming again.`,
        detail: null,
        emphasis: pledgeEmphasis(meta),
        amount: goldAmount(meta.total_amount_cents),
        action: { label: "Confirm again", href },
        href,
      });
    }
    /** D9 + R1: says both things, because the ordinary revocation row is suppressed on this path. */
    case NotificationType.PLEDGING_CLOSED: {
      const meta = safeMeta<PledgeNotificationMetadata>(n);
      if (!meta) {
        return copy({
          lead: "Pledging closed for a nomination you backed.",
          detail: "Your pledge is revoked and nothing was charged.",
          emphasis: null,
          amount: null,
          action: null,
          href: "/pledges",
        });
      }
      return copy({
        lead: `Pledging closed for ${pledgeSubject(meta)}, so your ${formatCents(meta.total_amount_cents)} pledge is revoked.`,
        detail: "Nothing was charged.",
        emphasis: pledgeEmphasis(meta),
        amount: struckAmount(meta.total_amount_cents),
        action: null,
        href: pledgeHref(meta),
      });
    }
    /**
     * THE FIRST ROW A BOOST HAS EVER PRODUCED.
     *
     * It is the OPPOSITE of every pledge row above and the copy has to carry
     * that: a boost is charged today, in Stripe's own checkout, with no condition
     * attached. So the mechanism line is `BOOST_TAKEOVER_COPY.chargedToday` —
     * imported from the takeover the fan just came through, not restated, so this
     * row and the pay step cannot end up describing the same money differently.
     *
     * There is no boost dashboard, so the row lands on the nomination it promoted.
     */
    case NotificationType.BOOST_RECORDED: {
      const meta = safeMeta<BoostNotificationMetadata>(n);
      if (!meta) {
        return copy({
          lead: "Your boost is recorded.",
          detail: BOOST_TAKEOVER_COPY.chargedToday,
          emphasis: null,
          amount: null,
          action: null,
          href: null,
        });
      }
      const nominee = pledgeEmphasis(meta);
      return copy({
        lead: nominee
          ? `You boosted ${nominee} on ${podcastLabel(meta)}.`
          : `You boosted ${podcastLabel(meta)}.`,
        detail: BOOST_TAKEOVER_COPY.chargedToday,
        emphasis: nominee,
        amount: { cents: meta.total_amount_cents, tone: "sky" },
        action: null,
        // The producer writes the slug, so this href never has to be built out of
        // a handle. It still degrades to the show page rather than to nothing.
        href: nominationHref(
          { podcast_slug: meta.podcast_slug },
          { nominee_slug: meta.nominee_slug, nominee_image: null, podcast_image: null }
        ),
      });
    }
    /**
     * Legacy, and unwritten since v1: no trigger, route or function inserts any
     * of these three. They are here so the switch is exhaustive rather than
     * carrying a default that would swallow a future member.
     */
    case NotificationType.DLOGO_INFO:
    case NotificationType.SPEAKER_ACCEPTED:
    case NotificationType.SPEAKER_REJECTED:
      return copy({
        lead: n.message ?? "Notification",
        detail: null,
        emphasis: null,
        amount: null,
        action: null,
        href: null,
      });
    default: {
      /**
       * Unreachable for any declared member — adding one without a branch is a
       * compile error here, which is the point. It still runs for a `type` value
       * that exists in the DB but not in the enum, since `notifications.type` is
       * a bare varchar with no CHECK.
       */
      const _exhaustive: never = n.type;
      void _exhaustive;
      return copy({
        lead: n.message ?? "Notification",
        detail: null,
        emphasis: null,
        amount: null,
        action: null,
        href: null,
      });
    }
  }
}

export function podcastIdFromMetadata(n: NotificationRow): string | null {
  const meta = safeMeta<{ podcast_id?: string }>(n);
  return meta?.podcast_id ?? null;
}

/**
 * The two names the subject lockup draws, straight off the snapshot in
 * `metadata` — never off the enrichment, which supplies pictures only. A face
 * can be missing and the row still says who it is about.
 */
export function subjectNames(n: NotificationRow): { nominee: string | null; podcast: string | null } {
  const meta = safeMeta<Record<string, unknown>>(n);
  if (!meta) return { nominee: null, podcast: null };

  const nomineeName = typeof meta.nominee_name === "string" ? meta.nominee_name.trim() : "";
  const guestName = typeof meta.guest_name === "string" ? meta.guest_name.trim() : "";
  const handle = usableHandle(typeof meta.x_handle === "string" ? meta.x_handle : null);
  const replier = typeof meta.replier_name === "string" ? meta.replier_name.trim() : "";
  const podcastName = typeof meta.podcast_name === "string" ? meta.podcast_name.trim() : "";
  const podcastSlug = typeof meta.podcast_slug === "string" ? meta.podcast_slug.trim() : "";

  return {
    nominee: nomineeName || guestName || replier || (handle ? `@${handle}` : null) || null,
    podcast: podcastName || podcastSlug || null,
  };
}
