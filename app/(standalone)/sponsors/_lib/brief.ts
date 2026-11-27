import { CATEGORIES, type CategoryDomain } from "@/constants/categories";
import type { SponsorTier } from "@/lib/nomination/sponsorTiers";
import { TIER_LABEL } from "./estimate";

/**
 * The sponsor brief: what a prospective sponsor sends from /sponsors, and the
 * text it arrives as.
 *
 * A brief is sent by the `sendSponsorBrief` Server Action (`actions.ts`), as
 * the claim dialog sends a host's email: one comment, kept as a row in
 * `feedbacks` and posted to the team's feedback Slack channel under its own
 * heading. There is no table of its own.
 */

/** Where a sponsor can write when the form is not an option. */
export const SPONSOR_CONTACT_EMAIL = "brian@dlogos.xyz";

/** Budget per nomination, as ranges a buyer can answer without a rate card. */
export const SPONSOR_BUDGETS = [
  { id: "under_1500", label: "Under $1,500" },
  { id: "1500_5000", label: "$1,500 to $5,000" },
  { id: "5000_20000", label: "$5,000 to $20,000" },
  { id: "20000_plus", label: "$20,000 or more" },
  { id: "unsure", label: "Not sure yet" },
] as const;

export type SponsorBudgetId = (typeof SPONSOR_BUDGETS)[number]["id"];

/** The budget range a whole-dollar figure falls in (the estimator's slider hands its value to the form). */
export function budgetIdFor(usd: number): SponsorBudgetId {
  if (usd < 1500) return "under_1500";
  if (usd < 5000) return "1500_5000";
  if (usd < 20000) return "5000_20000";
  return "20000_plus";
}

/**
 * The topics a sponsor can pick: the category registry's domains. A domain is
 * how /explore and the browse pages group nominations, so the estimator's
 * ranking and the brief speak the same taxonomy.
 *
 * Ordered for a buyer: the domains brands most often sell into first (TJ's
 * review named business, finance and health), then every other registry
 * domain in registry order, so a domain added to the registry shows up here
 * without an edit.
 */
const SPONSOR_TOPIC_LEAD = [
  "Business",
  "Finance",
  "Health & Longevity",
  "Technology",
  "Science",
  "Entertainment",
  "Sports",
] as const satisfies readonly CategoryDomain[];

const REGISTRY_DOMAINS: CategoryDomain[] = Array.from(new Set(CATEGORIES.map((c) => c.domain)));

export const SPONSOR_TOPICS: readonly CategoryDomain[] = [
  ...SPONSOR_TOPIC_LEAD.filter((d) => REGISTRY_DOMAINS.includes(d)),
  ...REGISTRY_DOMAINS.filter((d) => !(SPONSOR_TOPIC_LEAD as readonly string[]).includes(d)),
];

/** Where a brief was sent from on the page: the form itself, or the estimator's last step. */
export type SponsorBriefSource = "form" | "estimator";

/** The feedback comment cap (`schemas/feedback.ts`). A brief never goes over it. */
export const BRIEF_COMMENT_MAX = 1000;

/** The form's answers, as typed. */
export interface BriefDraft {
  brand: string;
  website: string;
  name: string;
  email: string;
  budget: SponsorBudgetId | null;
  tier: SponsorTier | null;
  topics: readonly string[];
  conversation: string;
  /** The path of the live nomination the conversation names, when it names one. */
  nominationHref: string | null;
  message: string;
  source: SponsorBriefSource;
}

const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();

/** `text` cut to `max`, never ending on half of an emoji: a lone surrogate would not survive the database insert. */
function clip(text: string, max: number): string {
  const cut = text.slice(0, max);
  return /[\uD800-\uDBFF]$/.test(cut) ? cut.slice(0, -1) : cut;
}

/** Every line of the brief but the message: what it is, then one labelled line per answer, blanks left out. */
function briefHead(draft: BriefDraft, origin: string): string {
  const website = oneLine(draft.website);
  const conversation = oneLine(draft.conversation);
  const link = draft.nominationHref ? `${origin}${draft.nominationHref}` : "";
  const budget = SPONSOR_BUDGETS.find((b) => b.id === draft.budget)?.label;

  const lines = [
    `Sponsor brief from /sponsors (${draft.source === "estimator" ? "sent from the estimator" : "sent from the form"})`,
    `Brand: ${oneLine(draft.brand)}${website ? ` (${website})` : ""}`,
    `Contact: ${[oneLine(draft.name), oneLine(draft.email)].filter(Boolean).join(", ")}`,
    budget ? `Budget per nomination: ${budget}` : null,
    draft.tier ? `Tier: ${TIER_LABEL[draft.tier]}` : null,
    draft.topics.length ? `Topics: ${draft.topics.join(", ")}` : null,
    conversation || link ? `Conversation: ${[conversation, link].filter(Boolean).join(", ")}` : null,
  ];
  return clip(lines.filter(Boolean).join("\n"), BRIEF_COMMENT_MAX);
}

const MESSAGE_LABEL = "\nMessage: ";

/**
 * How long "Anything else" can be with the rest of this brief, before the
 * cap. The form uses it as the field's limit, so what a sponsor types is what
 * the team reads.
 */
export function messageRoom(draft: BriefDraft, origin: string): number {
  return Math.max(0, BRIEF_COMMENT_MAX - briefHead(draft, origin).length - MESSAGE_LABEL.length);
}

/**
 * The brief as the comment the team reads in Slack. "Anything else" goes last
 * and is the only part ever cut to fit the cap (when an answer above it grew
 * after it was written), so the brand and the contact details always arrive.
 */
export function briefComment(draft: BriefDraft, origin: string): string {
  const head = briefHead(draft, origin);
  const message = draft.message.trim();
  const room = BRIEF_COMMENT_MAX - head.length - MESSAGE_LABEL.length;
  if (!message || room < 2) return head;
  if (message.length <= room) return `${head}${MESSAGE_LABEL}${message}`;
  return `${head}${MESSAGE_LABEL}${clip(message, room - 1).trimEnd()}…`;
}
