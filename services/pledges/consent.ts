import { and, eq, getTableColumns, isNotNull, notInArray, type SQL } from "drizzle-orm";
import type { PgColumn } from "drizzle-orm/pg-core";
import { podcastPledgeConsents, podcastPledges } from "@/db/schema";
import type { Db } from "@/db/client";
import type { PledgeEvent } from "@/interfaces/pledge";
import type { ErrorCode } from "@/lib/errors";
import { isAppError } from "@/lib/errors";
import type { Attribution } from "@/schemas/attribution";
import { hashConsentText, PLEDGE_CONSENT_VERSION } from "@/lib/pledging/server";
import { buildConsentRenderSnapshot, computePledgeEarmarkCents, estimatePledgeFeeCents } from "@/lib/pledging/shared";
import { insertPledgeEvent } from "./events";
import { pledgeRefusal } from "./refusal";
import { iso } from "@/services/discovery/rows";
import { nowIso } from "./rows";

/**
 * CONSENT (P2): the affirmation a charge rests on. `podcast_pledge_consents` is append-only (REVOKE
 * UPDATE/DELETE plus a trigger): supersession is expressed only by the pledge's pointer moving.
 */

/** The pledge-row fields the v2 consent text is re-derived from. */
export interface ConsentSourceRow {
  total_amount_cents?: number | null;
  earmark_cents?: number | null;
  fee_cents?: number | null;
  send_now_amount_cents?: number | null;
  send_later_amount_cents?: number | null;
  split_now_percent?: number | null;
  split_later_percent?: number | null;
  recipient_organization_name_snapshot?: string | null;
  recipient_organization_ein_snapshot?: string | null;
  is_public?: boolean | null;
  expires_at?: string | null;
  consent_render_snapshot?: { beneficiary_assignment_id?: string | null } | null;
}

/**
 * Re-derive the operative consent text from the PLEDGE ROW: the server is the source of truth for
 * what a fan agrees to, and the client's copy is verified against it, never believed. A draft with
 * no recorded beneficiary assignment (a v1 draft), no recipient snapshot or no expiry cannot
 * produce a v2 consent and throws (the caller refuses `consent_terms_unavailable`).
 */
export function buildConsentMaterialFromPledgeRow(row: ConsentSourceRow) {
  const assignmentId = row.consent_render_snapshot?.beneficiary_assignment_id ?? null;
  if (!assignmentId) throw new Error("Pledge has no recorded beneficiary assignment, so a v2 consent cannot be built; the draft must be rewritten");
  const beneficiaryName = row.recipient_organization_name_snapshot;
  if (!beneficiaryName) throw new Error("Pledge has no recipient organization snapshot, so a consent cannot name the recipient");
  const totalAmountCents = row.total_amount_cents ?? 0;
  const feeCents = row.fee_cents ?? estimatePledgeFeeCents(totalAmountCents);
  const expiresAt = row.expires_at;
  if (!expiresAt) throw new Error("Pledge has no expiry, so a consent cannot state the charge window");

  const renderSnapshot = buildConsentRenderSnapshot({
    totalAmountCents,
    // The earmark IS total - fee (D3): a row predating the column gets the figure the CHECK accepts.
    earmarkCents: row.earmark_cents ?? computePledgeEarmarkCents(totalAmountCents, feeCents),
    feeCents,
    beneficiaryName,
    beneficiaryEin: row.recipient_organization_ein_snapshot ?? null,
    beneficiaryAssignmentId: assignmentId,
    expiresAt,
    isPublic: row.is_public ?? true,
    sendNowAmountCents: row.send_now_amount_cents ?? 0,
    sendLaterAmountCents: row.send_later_amount_cents ?? totalAmountCents,
    splitNowPercent: row.split_now_percent ?? 0,
    splitLaterPercent: row.split_later_percent ?? 100,
  });
  return { consentText: renderSnapshot.consent_text, renderSnapshot };
}

/**
 * The state a caller just validated, re-asserted in its write's own WHERE, by column name:
 * equalities (`{ status: "confirmed", renewal_count: 0 }`) and columns that must be non-null.
 * Data rather than a callback, so a caller cannot forget it.
 */
export interface PledgeGuard {
  eq?: Record<string, unknown>;
  notNull?: string[];
}

const PLEDGE_COLUMNS: Record<string, PgColumn> = Object.fromEntries(Object.values(getTableColumns(podcastPledges)).map((c) => [c.name, c]));
const PLEDGE_KEYS: Record<string, string> = Object.fromEntries(Object.entries(getTableColumns(podcastPledges)).map(([key, c]) => [c.name, key]));

function pledgeColumn(name: string): PgColumn {
  const column = PLEDGE_COLUMNS[name];
  if (!column) throw new Error(`podcast_pledges has no column ${name}`);
  return column;
}

export function guardConditions(guard: PledgeGuard | undefined): SQL[] {
  return [
    ...Object.entries(guard?.eq ?? {}).map(([name, value]) => eq(pledgeColumn(name), value)),
    ...(guard?.notNull ?? []).map((name) => isNotNull(pledgeColumn(name))),
  ];
}

/** Lifecycle columns by name (`{ expires_at, renewal_count }`) as a Drizzle `set`. */
export function pledgeSetByName(updates: Record<string, unknown>): Partial<typeof podcastPledges.$inferInsert> {
  return Object.fromEntries(
    Object.entries(updates).map(([name, value]) => {
      const key = PLEDGE_KEYS[name];
      if (!key) throw new Error(`podcast_pledges has no column ${name}`);
      return [key, value];
    }),
  ) as Partial<typeof podcastPledges.$inferInsert>;
}

/**
 * States the consent block must NEVER be stamped onto, whatever the caller's guard: a renewal that
 * loses to a concurrent revocation must not write a fresh affirmation onto the revoked pledge (the
 * artifact D12 and §5.5 keep true). `expired` is absent on purpose: reactivation affirms a lapsed pledge.
 */
const CONSENT_FORBIDDEN_STATUSES = ["canceled", "refunded", "failed"];
const CONSENT_FORBIDDEN_CONDITIONAL_STATUSES = ["canceled", "refunded"];

export interface RecordConsentInput {
  ipAddress?: string | null;
  userAgent?: string | null;
  consentText: string;
  renderSnapshot: Record<string, unknown>;
  /** Where the pledge came from: written to the `consent_affirmed` event only, never the pledge row. */
  attribution?: Attribution;
  guard?: PledgeGuard;
}

/**
 * Record an affirmed consent: INSERT the immutable row, then point the pledge at it and stamp the
 * whole consent block (eight columns) in ONE conditional statement. Not one transaction, on
 * purpose: an orphan consent row is inert (nothing charges off it) and the fan can confirm again,
 * while the order and the two refusals below are what the receipts and the fan's messages describe.
 *
 * - The pointer write failed: `consent_pointer_not_updated` (the consent exists; confirming again is safe).
 * - It matched no row: the pledge moved (a revocation, a second click, a forbidden state):
 *   `consent_race_lost`, and the pledge's columns are untouched.
 *
 * The `consent_affirmed` event is bookkeeping after the operative act: logged, never fatal.
 */
export async function recordPledgeConsent(db: Db, pledgeId: string, input: RecordConsentInput): Promise<{ consentId: string; confirmedAt: string }> {
  const consentTextHash = hashConsentText(input.consentText);
  const confirmedAt = nowIso();
  const [consentRow] = await db
    .insert(podcastPledgeConsents)
    .values({
      pledgeId,
      consentTextVersion: PLEDGE_CONSENT_VERSION,
      consentText: input.consentText,
      consentTextHash,
      consentRenderSnapshot: input.renderSnapshot,
      consentIp: input.ipAddress ?? null,
      consentUserAgent: input.userAgent ?? null,
      confirmedAt,
    })
    .returning({ id: podcastPledgeConsents.id });
  if (!consentRow?.id) throw new Error("Consent row was not created");
  const consentId = consentRow.id;

  let moved: { id: string }[];
  try {
    moved = await db
      .update(podcastPledges)
      .set({
        consentConfirmedAt: confirmedAt,
        currentConsentId: consentId,
        consentTextVersion: PLEDGE_CONSENT_VERSION,
        consentTextHash,
        consentTextSnapshot: input.consentText,
        consentRenderSnapshot: input.renderSnapshot,
        consentIp: input.ipAddress ?? null,
        consentUserAgent: input.userAgent ?? null,
        updatedAt: confirmedAt,
      })
      .where(
        and(
          eq(podcastPledges.id, pledgeId),
          notInArray(podcastPledges.status, CONSENT_FORBIDDEN_STATUSES),
          notInArray(podcastPledges.conditionalStatus, CONSENT_FORBIDDEN_CONDITIONAL_STATUSES),
          ...guardConditions(input.guard),
        ),
      )
      .returning({ id: podcastPledges.id });
  } catch (error) {
    throw pledgeRefusal("consent_pointer_not_updated", { consentId }, error);
  }
  if (moved.length === 0) throw pledgeRefusal("consent_race_lost", { consentId });

  try {
    await insertPledgeEvent(db, {
      pledgeId,
      eventType: "consent_affirmed",
      description: "Backer affirmed the pledge terms.",
      actorType: "user",
      payload: { consent_id: consentId, consent_text_version: PLEDGE_CONSENT_VERSION, ...(input.attribution ? { attribution: input.attribution } : {}) },
    });
  } catch (eventError) {
    console.error("Pledge consent affirmed but its event was not recorded:", { pledgeId, consentId, eventError });
  }
  return { consentId, confirmedAt };
}

export interface AffirmAgainInput {
  pledgeId: string;
  consentText: string;
  renderSnapshot: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
  /** The lifecycle columns this act changes, by name. Empty for a re-affirmation. */
  pledgeUpdates?: Record<string, unknown>;
  /** The state the caller validated, re-asserted on BOTH writes (the consent block and the lifecycle columns). */
  guard: PledgeGuard;
  event: { eventType: PledgeEvent["event_type"]; description: string; payload?: Record<string, unknown> };
  /** The act's own refusals: a lost race (either write matched no row) and a lifecycle write that failed. */
  refusals: { raceLost: ErrorCode; notWritten: ErrorCode };
}

/**
 * RENEW, REACTIVATE, RE-AFFIRM: a new consent, then the lifecycle columns, both under the caller's
 * guard. CONSENT FIRST, deliberately: claiming the transition first could, on a crash between the
 * two, spend the fan's one renewal on nothing; consent-first's worst crash leaves an append-only
 * row and the renewal unspent, and retrying is correct.
 */
export async function affirmPledgeConsentAgain(db: Db, input: AffirmAgainInput): Promise<{ consentId: string; confirmedAt: string }> {
  let recorded: { consentId: string; confirmedAt: string };
  try {
    recorded = await recordPledgeConsent(db, input.pledgeId, {
      ipAddress: input.ipAddress ?? null,
      userAgent: input.userAgent ?? null,
      consentText: input.consentText,
      renderSnapshot: input.renderSnapshot,
      guard: input.guard,
    });
  } catch (error) {
    // Two writes can lose the race and one fan-visible fact answers both.
    if (isAppError(error) && error.code === "consent_race_lost") throw pledgeRefusal(input.refusals.raceLost, error.details);
    throw error;
  }
  const { consentId, confirmedAt } = recorded;

  const updates = input.pledgeUpdates ?? {};
  if (Object.keys(updates).length > 0) {
    let written: { id: string }[];
    try {
      written = await db
        .update(podcastPledges)
        .set({ ...pledgeSetByName(updates), updatedAt: confirmedAt })
        .where(and(eq(podcastPledges.id, input.pledgeId), ...guardConditions(input.guard)))
        .returning({ id: podcastPledges.id });
    } catch (error) {
      // The consent is on file and the pointer moved; the window it bought is not. Confirming again is safe.
      throw pledgeRefusal(input.refusals.notWritten, { consentId }, error);
    }
    // Zero rows: someone else moved first (a second click, a revocation, a confirmed episode).
    if (written.length === 0) throw pledgeRefusal(input.refusals.raceLost, { consentId });
  }

  try {
    await insertPledgeEvent(db, {
      pledgeId: input.pledgeId,
      eventType: input.event.eventType,
      description: input.event.description,
      actorType: "user",
      payload: { consent_id: consentId, ...(input.event.payload ?? {}) },
    });
  } catch (eventError) {
    console.error("Pledge lifecycle act completed but its event was not recorded:", { pledgeId: input.pledgeId, consentId, eventType: input.event.eventType, eventError });
  }
  return { consentId, confirmedAt };
}

/**
 * The earliest affirmation for a pledge (R4's renewal anchor), DERIVED, never stored: the consents
 * table is immutable, so its earliest `confirmed_at` cannot drift. Null when none, and the caller refuses.
 */
export async function getFirstConsentConfirmedAt(db: Db, pledgeId: string): Promise<string | null> {
  const [row] = await db
    .select({ confirmedAt: podcastPledgeConsents.confirmedAt })
    .from(podcastPledgeConsents)
    .where(and(eq(podcastPledgeConsents.pledgeId, pledgeId), isNotNull(podcastPledgeConsents.confirmedAt)))
    .orderBy(podcastPledgeConsents.confirmedAt)
    .limit(1);
  return iso(row?.confirmedAt);
}
