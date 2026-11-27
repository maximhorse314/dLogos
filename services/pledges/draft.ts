import type Stripe from "stripe";
import { and, desc, eq, inArray, isNull, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { nominationBeneficiaries as nb, podcastPledges as pp, podcasts, profiles } from "@/db/schema";
import type { Db } from "@/db/client";
import type { ResolvedBeneficiary } from "@/interfaces/pledge";
import { effectivePledgeEnabled, showPledgeEnabled } from "@/lib/pledging/pledgeSwitch";
import { hashConsentText, PLEDGE_CONSENT_VERSION, SLOT_OCCUPYING_CONDITIONAL_STATUSES } from "@/lib/pledging/server";
import { buildConsentRenderSnapshot, calculateSplitAmountsFromPercentages, computePledgeEarmarkCents, estimatePledgeFeeCents } from "@/lib/pledging/shared";
import { getPledgeGating } from "@/services/appConfig/pledgeGating";
import type { PledgeRowData } from "./contract";
import { insertPledgeEvent } from "./events";
import { defaultPledgeExpiresAt } from "./lifecycle";
import { isNominationPledgingClosed } from "./predicates";
import { pledgeRefusal } from "./refusal";
import { nowIso, pgErrorCode, snakeRow, UNIQUE_VIOLATION } from "./rows";
import { readPledgeOverride } from "./switchReads";

/**
 * THE DRAFT: everything a pledge needs before anything exists at Stripe (S5). The context (show,
 * nominee, the pledging switch), the Stripe customer, the beneficiary pinned, and the pending row
 * with its consent snapshot. The SetupIntent is bound to the draft afterwards.
 */

/** A NULL nominee matches NULL, never `= null` (which matches nothing). */
const nominee = (column: PgColumn, nomineeProfileId: string | null): SQL => (nomineeProfileId === null ? isNull(column) : eq(column, nomineeProfileId));

export interface PledgeContext {
  podcastId: string;
  podcastName: string;
  podcastSlug: string;
  nomineeProfileId: string | null;
  guestXHandle: string | null;
  guestName: string;
}

/**
 * The pledge's target. The nominee is a person, named by profile slug and resolved to the profile
 * ROW (`nominee_profile_id` is what a pledge is keyed on; the X handle is copied as display data, and
 * an X-less nominee has none). A slug that resolves to nobody is refused, never dropped into a show-level
 * pledge. Pledging must be on HERE (the nomination's override, else the show's switch, else the
 * global default); a failed override read throws rather than falling back to the show.
 */
export async function fetchPodcastPledgeContext(db: Db, podcastId: string, nomineeSlug?: string | null): Promise<PledgeContext> {
  const [podcast] = await db.select({ id: podcasts.id, name: podcasts.name, slug: podcasts.slug, pageConfig: podcasts.pageConfig }).from(podcasts).where(eq(podcasts.id, podcastId)).limit(1);
  if (!podcast) throw pledgeRefusal("podcast_not_found");

  let nomineeProfileId: string | null = null;
  let guestName = nomineeSlug ?? "Guest";
  let resolvedHandle: string | null = null;

  if (nomineeSlug) {
    const [profile] = await db
      .select({ id: profiles.id, firstName: profiles.firstName, lastName: profiles.lastName, xHandle: profiles.xHandle })
      .from(profiles)
      .where(eq(profiles.slug, nomineeSlug.trim().toLowerCase()))
      .limit(1);
    if (!profile) throw pledgeRefusal("nominee_not_found");
    nomineeProfileId = profile.id;
    resolvedHandle = profile.xHandle ?? null;
    guestName = [profile.firstName, profile.lastName].filter(Boolean).join(" ").trim() || profile.xHandle || guestName;
  }

  const [override, gating] = await Promise.all([readPledgeOverride(db, podcast.id, nomineeProfileId), getPledgeGating(db)]);
  if (!effectivePledgeEnabled(showPledgeEnabled(podcast.pageConfig, gating.enabledByDefault), override)) throw pledgeRefusal("pledge_not_enabled_for_podcast");

  return { podcastId: podcast.id, podcastName: podcast.name, podcastSlug: podcast.slug, nomineeProfileId, guestXHandle: resolvedHandle, guestName };
}

export interface BackerProfileRow {
  id: string;
  email: string | null;
  first_name: string | null;
  last_name: string | null;
  stripe_customer_id: string | null;
}

/** Does this Stripe account hold the customer? False only when Stripe says it is missing or deleted. */
async function stripeCustomerExists(stripe: Stripe, customerId: string): Promise<boolean> {
  try {
    const customer = await stripe.customers.retrieve(customerId);
    return !(customer as { deleted?: boolean }).deleted;
  } catch (error) {
    if ((error as { code?: string }).code === "resource_missing") return false;
    throw error;
  }
}

/**
 * The backer's Stripe customer. A stored id is checked with Stripe first: `profiles` is shared by
 * every environment writing to the database, but a customer exists only in the account that minted
 * it. Only "missing or deleted" replaces it; any other failure throws, so a network blip cannot mint
 * a second customer for someone who already has one.
 */
export async function ensureStripeCustomerForProfile(db: Db, stripe: Stripe, profileId: string): Promise<{ stripeCustomerId: string; profile: BackerProfileRow }> {
  const [row] = await db
    .select({ id: profiles.id, email: profiles.email, firstName: profiles.firstName, lastName: profiles.lastName, stripeCustomerId: profiles.stripeCustomerId })
    .from(profiles)
    .where(eq(profiles.id, profileId))
    .limit(1);
  if (!row) throw new Error("Unable to load profile");
  const profile: BackerProfileRow = { id: row.id, email: row.email ?? null, first_name: row.firstName ?? null, last_name: row.lastName ?? null, stripe_customer_id: row.stripeCustomerId ?? null };

  if (profile.stripe_customer_id && (await stripeCustomerExists(stripe, profile.stripe_customer_id))) {
    return { stripeCustomerId: profile.stripe_customer_id, profile };
  }
  const customer = await stripe.customers.create({
    email: profile.email ?? undefined,
    name: [profile.first_name, profile.last_name].filter(Boolean).join(" ") || undefined,
    metadata: { profile_id: profileId },
  });
  await db.update(profiles).set({ stripeCustomerId: customer.id }).where(eq(profiles.id, profileId));
  return { stripeCustomerId: customer.id, profile: { ...profile, stripe_customer_id: customer.id } };
}

/** A beneficiary whose assignment row EXISTS: the consent preimage and the draft's column need its id. */
export type MaterializedBeneficiary = ResolvedBeneficiary & { assignment_id: string };

/** True when the resolved beneficiary was INHERITED (the show's or the global default), not pinned to this nomination. */
export function beneficiaryNeedsMaterialization(beneficiary: ResolvedBeneficiary): boolean {
  return beneficiary.source !== "nomination" || beneficiary.assignment_id === null;
}

/**
 * THE INTEGRITY RULE: AN INHERITED BENEFICIARY IS PINNED BEFORE ANY MONEY NAMES IT. D9's freeze can
 * only hold a row, so the first pledge prepared against a nomination writes the assignment down (the
 * whole inherited set, so the fan's pick does not hide the other causes from everyone after them).
 * The unique rule is a functional index, so this INSERTs and treats 23505 as "the racer's row won,
 * read it back". `PLD01` (the organization is no longer an eligible recipient) is the same
 * `pledge_no_beneficiary` the resolver would have answered a moment earlier.
 */
export async function materializeNominationBeneficiary(
  db: Db,
  input: { podcastId: string; nomineeProfileId: string | null; beneficiary: ResolvedBeneficiary; beneficiaries?: ResolvedBeneficiary[] },
): Promise<MaterializedBeneficiary> {
  const { podcastId, nomineeProfileId, beneficiary } = input;
  if (!beneficiaryNeedsMaterialization(beneficiary)) return beneficiary as MaterializedBeneficiary;

  const pinned = (assignmentId: string): MaterializedBeneficiary => ({
    ...beneficiary,
    assignment_id: assignmentId,
    source: "nomination",
    is_podcast_default: nomineeProfileId === null,
  });
  const inherited = (input.beneficiaries ?? []).filter(beneficiaryNeedsMaterialization);
  const toPin = inherited.some((b) => b.organization.id === beneficiary.organization.id) ? inherited : [beneficiary];
  const now = nowIso();

  try {
    const rows = await db
      .insert(nb)
      .values(
        toPin.map((b) => ({
          podcastId,
          nomineeProfileId,
          organizationId: b.organization.id,
          // The snapshot the resolver just took: the consent sentence names these strings.
          organizationNameSnapshot: b.organization_name_snapshot,
          organizationEinSnapshot: b.organization_ein_snapshot,
          // No actor: this was nobody's individual decision, it is the configured default written down.
          setBy: null,
          setByRole: b.set_by_role,
          position: b.position ?? 1,
          chosenBy: b.chosen_by ?? (b.set_by_role === "podcaster" ? "show" : "dlogos"),
          createdAt: now,
          updatedAt: now,
        })),
      )
      .returning({ id: nb.id, organizationId: nb.organizationId });
    const own = rows.find((row) => row.organizationId === beneficiary.organization.id);
    if (own) return pinned(own.id);
    throw new Error("Failed to materialize the nomination beneficiary");
  } catch (error) {
    const code = pgErrorCode(error);
    if (code === UNIQUE_VIOLATION) {
      const [existing] = await db
        .select({ id: nb.id })
        .from(nb)
        .where(and(eq(nb.podcastId, podcastId), eq(nb.organizationId, beneficiary.organization.id), nominee(nb.nomineeProfileId, nomineeProfileId)))
        .limit(1);
      if (existing) return pinned(existing.id);
    }
    if (code === "PLD01") {
      throw pledgeRefusal("pledge_no_beneficiary", {
        detail: `Default for podcast ${podcastId} / nominee ${nomineeProfileId ?? "general"} names organization ${beneficiary.organization.id}, which is no longer an eligible recipient`,
      });
    }
    throw error;
  }
}

export interface PreparePledgeDraftInput {
  podcastId: string;
  podcastName: string;
  podcastSlug: string;
  /** Canonical nominee identity; null for a podcast-level pledge. */
  nomineeProfileId?: string | null;
  guestXHandle?: string | null;
  guestName: string;
  profileId: string;
  totalAmountCents: number;
  splitNowPercent: number;
  splitLaterPercent: number;
  /** From the resolver (D4), never the request body: the consent names the assignment. */
  beneficiary: ResolvedBeneficiary;
  /** Every beneficiary the nomination resolved to, primary first (pinned together when inherited). */
  beneficiaries?: ResolvedBeneficiary[];
  stripeCustomerId: string;
  customerEmail?: string | null;
  customerName?: string | null;
  isPublic: boolean;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * The pending draft, inserted or updated in place. Refused BEFORE the first write when pledging is
 * closed for the nomination (R1) or the backer already holds its active slot (the unique index
 * would refuse at confirmation, after a card was taken). A material redraft clears BOTH halves of
 * the affirmation (the timestamp and the consent pointer the charge claim reads). Two submits that
 * pass the dedupe read together: the loser lands on the winner's row.
 */
export async function createOrUpdatePendingPledgeDraft(db: Db, input: PreparePledgeDraftInput): Promise<PledgeRowData> {
  const split = calculateSplitAmountsFromPercentages(input.totalAmountCents, input.splitNowPercent, input.splitLaterPercent);
  const feeCents = estimatePledgeFeeCents(input.totalAmountCents);
  const earmarkCents = computePledgeEarmarkCents(input.totalAmountCents, feeCents);
  const nomineeProfileId = input.nomineeProfileId ?? null;

  if (await isNominationPledgingClosed(db, { podcastId: input.podcastId, nomineeProfileId })) {
    throw pledgeRefusal("pledging_closed", { podcastId: input.podcastId, nomineeProfileId });
  }

  const [slotHolder] = await db
    .select({ id: pp.id })
    .from(pp)
    .where(
      and(
        eq(pp.backerId, input.profileId),
        eq(pp.podcastId, input.podcastId),
        eq(pp.status, "confirmed"),
        inArray(pp.conditionalStatus, SLOT_OCCUPYING_CONDITIONAL_STATUSES),
        nominee(pp.nomineeProfileId, nomineeProfileId),
      ),
    )
    .limit(1);
  if (slotHolder) throw pledgeRefusal("active_pledge_exists");

  // After the refusals (a refused pledge leaves no assignment behind), before the first write.
  const beneficiary = await materializeNominationBeneficiary(db, { podcastId: input.podcastId, nomineeProfileId, beneficiary: input.beneficiary, beneficiaries: input.beneficiaries });

  const findPendingDraft = async () => {
    const [row] = await db
      .select()
      .from(pp)
      .where(and(eq(pp.backerId, input.profileId), eq(pp.podcastId, input.podcastId), eq(pp.status, "pending"), nominee(pp.nomineeProfileId, nomineeProfileId)))
      .orderBy(desc(pp.createdAt))
      .limit(1);
    return row ?? null;
  };

  const expiresAt = defaultPledgeExpiresAt();
  const consentSnapshot = buildConsentRenderSnapshot({
    totalAmountCents: input.totalAmountCents,
    earmarkCents,
    feeCents,
    beneficiaryName: beneficiary.organization_name_snapshot,
    beneficiaryEin: beneficiary.organization_ein_snapshot,
    beneficiaryAssignmentId: beneficiary.assignment_id,
    expiresAt,
    isPublic: input.isPublic,
    sendNowAmountCents: split.sendNowAmount,
    sendLaterAmountCents: split.sendLaterAmount,
    splitNowPercent: split.splitNowPercent,
    splitLaterPercent: split.splitLaterPercent,
  });
  const consentText = consentSnapshot.consent_text;
  const consentTextHash = hashConsentText(consentText);

  const draftValues = {
    podcastId: input.podcastId,
    nomineeProfileId,
    xHandle: input.guestXHandle ?? null,
    backerId: input.profileId,
    totalAmountCents: input.totalAmountCents,
    sendNowAmountCents: split.sendNowAmount,
    sendLaterAmountCents: split.sendLaterAmount,
    splitNowPercent: split.splitNowPercent,
    splitLaterPercent: split.splitLaterPercent,
    feeCents,
    earmarkCents,
    currency: "usd",
    status: "pending",
    conditionalStatus: "none",
    recipientOrganizationId: beneficiary.organization.id,
    recipientOrganizationNameSnapshot: beneficiary.organization_name_snapshot,
    recipientOrganizationEinSnapshot: beneficiary.organization_ein_snapshot,
    // The same assignment the consent snapshot names, as a column: the claim's terms guard reads it.
    beneficiaryAssignmentId: beneficiary.assignment_id,
    podcastNameSnapshot: input.podcastName,
    podcastSlugSnapshot: input.podcastSlug,
    guestNameSnapshot: input.guestName,
    stripeCustomerId: input.stripeCustomerId,
    // No intent columns: the draft precedes any Stripe call, and nulling them here would wipe a live intent.
    customerEmail: input.customerEmail ?? null,
    customerName: input.customerName ?? null,
    isPublic: input.isPublic,
    expiresAt,
    consentTextVersion: PLEDGE_CONSENT_VERSION,
    consentTextHash,
    consentTextSnapshot: consentText,
    consentRenderSnapshot: consentSnapshot as unknown as Record<string, unknown>,
    consentIp: input.ipAddress ?? null,
    consentUserAgent: input.userAgent ?? null,
    latestErrorMessage: null,
    updatedAt: nowIso(),
  };

  /** S20: every number the fan was shown, compared explicitly (the hash alone was once narrower than it looked). */
  const consentStillDescribesDraft = (row: typeof pp.$inferSelect) =>
    row.consentTextHash === consentTextHash &&
    row.recipientOrganizationId === beneficiary.organization.id &&
    row.recipientOrganizationNameSnapshot === beneficiary.organization_name_snapshot &&
    row.recipientOrganizationEinSnapshot === beneficiary.organization_ein_snapshot &&
    ((row.consentRenderSnapshot as { beneficiary_assignment_id?: string | null } | null)?.beneficiary_assignment_id ?? null) === beneficiary.assignment_id &&
    row.isPublic === input.isPublic &&
    row.totalAmountCents === input.totalAmountCents &&
    row.sendNowAmountCents === split.sendNowAmount &&
    row.sendLaterAmountCents === split.sendLaterAmount &&
    row.splitNowPercent === split.splitNowPercent &&
    row.splitLaterPercent === split.splitLaterPercent &&
    row.feeCents === feeCents &&
    row.earmarkCents === earmarkCents;

  const updatePendingDraft = async (row: typeof pp.$inferSelect): Promise<PledgeRowData> => {
    // A reused draft sheds a pre-D1 send-now intent (the reconciler would poll it forever).
    const redraft = { ...draftValues, immediatePaymentIntentId: null };
    const [updated] = await db
      .update(pp)
      .set(consentStillDescribesDraft(row) ? redraft : { ...redraft, consentConfirmedAt: null, currentConsentId: null })
      .where(eq(pp.id, row.id))
      .returning();
    if (!updated) throw new Error(`Pending pledge draft ${row.id} vanished before it could be updated`);
    return snakeRow(pp, updated) as PledgeRowData;
  };

  const existing = await findPendingDraft();
  if (existing) return updatePendingDraft(existing);

  let inserted: typeof pp.$inferSelect;
  try {
    [inserted] = await db.insert(pp).values({ ...draftValues, createdAt: nowIso() }).returning();
  } catch (error) {
    // The partial unique index `podcast_pledges_pending_draft_key` lets exactly one racer insert.
    if (pgErrorCode(error) === UNIQUE_VIOLATION) {
      const raced = await findPendingDraft();
      if (raced) return updatePendingDraft(raced);
    }
    throw error;
  }
  await insertPledgeEvent(db, { pledgeId: inserted.id, eventType: "pledge_created", description: "Pledge contract created." });
  return snakeRow(pp, inserted) as PledgeRowData;
}
