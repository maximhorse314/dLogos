import type { PledgeContract, PledgeStatus } from "@/interfaces/pledge";
import {
  BENEFICIARY_CHOSEN_BY_VALUES,
  MAX_NOMINATION_BENEFICIARIES,
  type BeneficiaryChosenBy,
} from "@/interfaces/pledge";
import type { AdminBeneficiaryAssignment } from "@/hooks/usePledges";
import type { HubEntity } from "@/components/admin/hub/types";

/**
 * The (podcast, nominee) key the beneficiary trigger uses:
 * COALESCE(nominee_profile_id::text, 'general'). Mirrored so a show-level row and a
 * pledge with no nominee land on the same key here as they do in the database.
 *
 * NOTE what used to live above this and deliberately no longer does:
 * `pledgeFreezesBeneficiary` / `buildBeneficiaryFreezeCounts`, a CLIENT-SIDE copy of
 * the freeze predicate. The admin beneficiaries route now reports `freeze_active`
 * itself, computed from the trigger's predicate AND the non-production override that
 * no client can see. A second predictor here would go wrong the first time an admin
 * lifted the freeze, and it would go wrong in the direction of claiming a lock that
 * does not exist.
 */
export function beneficiaryAssignmentKey(
  podcastId: string,
  nomineeProfileId: string | null
): string {
  return `${podcastId}:${nomineeProfileId ?? "general"}`;
}

/**
 * WHERE A SET OF CAUSES IS WRITTEN: a nomination (podcast + nominee PROFILE id) or a show's
 * default (podcast, nominee null). Keyed on the profile id, never on an X handle: an
 * X-less nominee has none, and the beneficiaries route takes the profile id.
 */
export interface CauseTarget {
  podcastId: string;
  /** `null` = the show-level default every nomination on the podcast falls back to. */
  nomineeProfileId: string | null;
  /** What was picked, for the marks and the name. */
  entity: HubEntity;
}

/**
 * The target a hub entity names. A speaker alone names no target: causes belong to a
 * nomination or to a show, never to a person across every show they are wanted on.
 */
export function causeTargetFromEntity(entity: HubEntity): CauseTarget | null {
  const podcastId = entity.podcast?.id;
  if (!podcastId) return null;
  if (entity.kind === "podcast") return { podcastId, nomineeProfileId: null, entity };
  if (entity.kind === "nomination" && entity.speaker?.id) {
    return { podcastId, nomineeProfileId: entity.speaker.id, entity };
  }
  return null;
}

export interface CauseSlot {
  position: number;
  cause: AdminBeneficiaryAssignment | null;
}

/**
 * One target's slots 1..MAX, empty ones null, from a list that may hold other
 * nominations and the show default. Shared by the Admin Hub's Causes section and the
 * /admin Pledges pane so the two cannot file a row in different slots. A row with no
 * `position` predates the slots migration and is the primary.
 */
export function causeSlotsFor(
  assignments: readonly AdminBeneficiaryAssignment[],
  podcastId: string,
  nomineeProfileId: string | null,
): CauseSlot[] {
  const mine = assignments.filter(
    (row) => row.podcast_id === podcastId && (row.nominee_profile_id ?? null) === nomineeProfileId,
  );
  return Array.from({ length: MAX_NOMINATION_BENEFICIARIES }, (_, i) => {
    const position = i + 1;
    return { position, cause: mine.find((row) => (row.position ?? 1) === position) ?? null };
  });
}

/**
 * The "Chosen by" a row states: an admin's explicit value, else the legacy reading of
 * `set_by_role`. The same rule as `deriveChosenBy` in lib/pledging/beneficiary.ts, restated
 * here because that module reads app_configs through a server service and must not ride
 * into a client bundle.
 */
export function causeChosenBy(row: {
  chosen_by?: string | null;
  set_by_role?: string | null;
}): BeneficiaryChosenBy {
  if (row.chosen_by && (BENEFICIARY_CHOSEN_BY_VALUES as readonly string[]).includes(row.chosen_by)) {
    return row.chosen_by as BeneficiaryChosenBy;
  }
  return row.set_by_role === "podcaster" ? "show" : "dlogos";
}

export type PledgeLedgerStateFilter = "all" | PledgeStatus;

export function filterPledgeLedger(
  pledges: PledgeContract[],
  input: { query: string; status: PledgeLedgerStateFilter }
): PledgeContract[] {
  const query = input.query.trim().toLocaleLowerCase();

  return pledges.filter((pledge) => {
    if (input.status !== "all" && pledge.status !== input.status) return false;
    if (!query) return true;

    return [
      pledge.id,
      pledge.podcast_name,
      pledge.guest_name,
      pledge.recipient_organization_name,
      pledge.status,
      pledge.conditional_status,
    ].some((value) => value?.toLocaleLowerCase().includes(query));
  });
}
