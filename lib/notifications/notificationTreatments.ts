import {
  AlertTriangle,
  Check,
  CircleSlash,
  HandHeart,
  Megaphone,
  MessageCircle,
  RotateCcw,
  X,
  Zap,
  type LucideIcon,
} from "lucide-react";
import { NotificationType } from "@/interfaces/notification";

/**
 * ONE REGISTRY for everything about a notification type that is not its words.
 *
 * The row needs four decisions per type — which badge colour, which glyph, which
 * subject lockup, which filter it answers to — and every one of them is a
 * dispatch over the same enum. Four switches would be four places to forget a
 * type, and the failure mode is silent in three of them: a missing badge renders
 * a hole, a missing lockup renders a bare row, a missing filter makes the row
 * unreachable under the tab it belongs to. Only the copy switch fails loudly,
 * because it has a `never` guard.
 *
 * So this is a `Record<NotificationType, Treatment>` rather than a function: the
 * compiler refuses an incomplete record, which gives the other three the same
 * protection `renderCopy`'s `never` already gives the first (the taxonomy →
 * one-registry pattern CLAUDE.md §1 prescribes).
 *
 * `notificationTreatments.test.ts` pins the pair with `LIVE_NOTIFICATION_TYPES`
 * in both directions, because a table can be complete and a list stale — the
 * g144 class, where a control exists in the code and nowhere on the screen.
 */

/** The badge fill. Solid, with a paper glyph, per the approved mock (v2). */
export type NotificationTone =
  | "gold" // pledge, the conditional money
  | "sky" // boost, the money that moves today
  | "violet" // votes and milestones
  | "teal" // another person acted (replies)
  | "warn" // this row needs the reader to do something
  | "mute"; // terminal: the thing is over and nothing was charged

/** Which lockup carries the subject. */
export type NotificationSubjectKind =
  /** Gold-ring speaker + blinking arrow + violet-plate show, the nomination-card pair. */
  | "pair"
  /** A single teal hexagon for the person who acted. */
  | "actor"
  /** Nothing resolvable: badge alone. Legacy rows, and anything unknown. */
  | "none";

/**
 * The filter tabs. `null` means "All only": the row is real and rendered, it
 * simply has no tab of its own. Replies and the three legacy types are that.
 */
export type NotificationFilterKey = "votes" | "pledges" | "boosts";

export interface NotificationTreatment {
  tone: NotificationTone;
  icon: LucideIcon;
  subject: NotificationSubjectKind;
  filter: NotificationFilterKey | null;
  /**
   * The row is dimmed: the thing it describes is over and cannot be acted on.
   * Only the two terminal money rows, and both say "Nothing was charged".
   */
  dim?: true;
}

export const NOTIFICATION_TREATMENTS: Record<NotificationType, NotificationTreatment> = {
  [NotificationType.NOMINATION_SIGNED]: {
    tone: "violet",
    icon: Check,
    subject: "pair",
    filter: "votes",
  },
  [NotificationType.NOMINATION_MILESTONE]: {
    tone: "violet",
    icon: Megaphone,
    subject: "pair",
    filter: "votes",
  },
  [NotificationType.EPISODE_COMMENT_REPLY]: {
    tone: "teal",
    icon: MessageCircle,
    // The metadata identifies the replier by DISPLAY NAME only — no profile id,
    // no avatar, and names are not unique — so the hexagon carries initials and
    // nothing pretends to be a photo. Widening this needs an insert-side change
    // to the comments route, which v1 deliberately does not make.
    subject: "actor",
    filter: null,
  },
  [NotificationType.PLEDGE_AFFIRMED]: {
    tone: "gold",
    icon: HandHeart,
    subject: "pair",
    filter: "pledges",
  },
  [NotificationType.PLEDGE_REVOKED]: {
    tone: "mute",
    icon: X,
    subject: "pair",
    filter: "pledges",
    dim: true,
  },
  [NotificationType.PLEDGE_RENEWED]: {
    tone: "gold",
    icon: RotateCcw,
    subject: "pair",
    filter: "pledges",
  },
  [NotificationType.PLEDGE_CHARGED]: {
    tone: "gold",
    icon: Check,
    subject: "pair",
    filter: "pledges",
  },
  [NotificationType.PLEDGE_CHARGE_FAILED]: {
    tone: "warn",
    icon: AlertTriangle,
    subject: "pair",
    filter: "pledges",
  },
  [NotificationType.PLEDGE_REAFFIRMATION_REQUIRED]: {
    tone: "warn",
    icon: RotateCcw,
    subject: "pair",
    filter: "pledges",
  },
  [NotificationType.PLEDGING_CLOSED]: {
    tone: "mute",
    icon: CircleSlash,
    subject: "pair",
    filter: "pledges",
    dim: true,
  },
  [NotificationType.BOOST_RECORDED]: {
    tone: "sky",
    icon: Zap,
    subject: "pair",
    filter: "boosts",
  },
  // Legacy, unwritten since v1. A neutral row and nothing more: they carry no
  // metadata shape, so there is no subject to draw and no tab to file them under.
  [NotificationType.DLOGO_INFO]: { tone: "violet", icon: Check, subject: "none", filter: null },
  [NotificationType.SPEAKER_ACCEPTED]: { tone: "violet", icon: Check, subject: "none", filter: null },
  [NotificationType.SPEAKER_REJECTED]: { tone: "mute", icon: X, subject: "none", filter: null },
};

/**
 * The fall-back treatment for a `type` value that is in the DATABASE but not in
 * the enum — `notifications.type` is a bare varchar with no CHECK, so this is
 * reachable. Neutral, unfiled, no subject: the same honesty `renderCopy`'s
 * runtime default keeps, which is to render the row without inventing anything.
 */
export const UNKNOWN_TREATMENT: NotificationTreatment = {
  tone: "mute",
  icon: Check,
  subject: "none",
  filter: null,
};

export function treatmentFor(type: NotificationType): NotificationTreatment {
  return NOTIFICATION_TREATMENTS[type] ?? UNKNOWN_TREATMENT;
}

/**
 * The tab row, in the approved order. Derived membership: a tab's members are
 * whatever the table files under it, so adding a type to the table is the whole
 * change and a tab can never be missing a type that claims it.
 */
export const NOTIFICATION_FILTERS = [
  { key: "all", label: "All" },
  { key: "votes", label: "Votes" },
  { key: "pledges", label: "Pledges" },
  { key: "boosts", label: "Boosts" },
] as const;

export type NotificationTab = (typeof NOTIFICATION_FILTERS)[number]["key"];

/** "All" shows everything, including the rows with no tab of their own. */
export function matchesTab(type: NotificationType, tab: NotificationTab): boolean {
  if (tab === "all") return true;
  return treatmentFor(type).filter === tab;
}
