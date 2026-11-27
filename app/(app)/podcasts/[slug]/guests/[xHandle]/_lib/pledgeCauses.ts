import type { PublicBeneficiaryResponse } from "@/interfaces/pledge";

/**
 * WHAT EACH CAUSE ROW SHOWS (docs/archive/superpowers/specs/2026-10-07-pledges-section-ledger-design.md, L1/L5).
 *
 * Decided here, once, so the section and its tests agree. The rule that matters: "Be the
 * first" says nobody has pledged to this cause, so it is only said when the per-cause read
 * SUCCEEDED and found nothing. A failed read is "unknown" and shows no amount. One cause shows
 * no amount at all, because the headline total already says it.
 *
 * Nor is it said when the headline has backers and NONE of the listed causes holds their money:
 * those pledges name no cause (older pledges) or a cause no longer listed. "Be the first" on
 * every row would deny money the headline shows, so the amounts are unknown instead.
 */

/** What each cause has been pledged, keyed by organization id. */
export type CausePledgeTotals = Record<string, { cents: number; backers: number }>;

export type CauseAmount =
  | { kind: "total"; cents: number; backers: number }
  | { kind: "first" }
  | { kind: "unknown" }
  | { kind: "hidden" };

export interface CauseRow {
  id: string;
  beneficiary: PublicBeneficiaryResponse;
  amount: CauseAmount;
}

/** The RPC's rows (bigints arrive as strings) as a lookup by organization id. */
export function toCausePledgeTotals(rows: unknown): CausePledgeTotals {
  const totals: CausePledgeTotals = {};
  if (!Array.isArray(rows)) return totals;
  for (const row of rows as Array<Record<string, unknown> | null>) {
    const id = row?.organization_id;
    if (typeof id !== "string" || !id) continue;
    totals[id] = {
      cents: Number(row?.total_amount_cents ?? 0) || 0,
      backers: Number(row?.unique_backers ?? 0) || 0,
    };
  }
  return totals;
}

export function buildCauseRows(
  causes: PublicBeneficiaryResponse[],
  totals: CausePledgeTotals | null,
  headlineBackers = 0,
): CauseRow[] {
  const ordered = causes
    .map((beneficiary, index) => ({ beneficiary, rank: beneficiary.position ?? index + 1, index }))
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map(({ beneficiary }) => beneficiary);
  const several = ordered.length > 1;
  const unplaced =
    totals !== null &&
    headlineBackers > 0 &&
    !ordered.some((beneficiary) => (totals[beneficiary.organization.id]?.cents ?? 0) > 0);
  const known = unplaced ? null : totals;
  return ordered.map((beneficiary) => {
    const id = beneficiary.organization.id;
    const total = known?.[id];
    const amount: CauseAmount = !several
      ? { kind: "hidden" }
      : known === null
        ? { kind: "unknown" }
        : total && total.cents > 0
          ? { kind: "total", cents: total.cents, backers: total.backers }
          : { kind: "first" };
    return { id, beneficiary, amount };
  });
}
