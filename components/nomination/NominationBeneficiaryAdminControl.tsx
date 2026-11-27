"use client";

import { useState } from "react";
import Link from "next/link";
import { Lock, Pencil, Plus } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAdminBeneficiaries, useVerifiedOrganizations } from "@/hooks/usePledges";
import { BeneficiaryOrganizationPicker } from "@/components/admin/pledges/BeneficiaryOrganizationPicker";

/**
 * SETTING A NOMINATION'S BENEFICIARY FROM THE NOMINATION (D4).
 *
 * The routes and the hooks have existed since P5, and the only way to reach them was
 * /admin -> Pledges -> Beneficiaries, a pane that takes a podcast UUID and a nominee UUID as
 * TYPED TEXT. So the person who could see that a nomination was missing its recipient was on a
 * page that could not fix it, and fixing it meant copying two ids out of a URL. This is the same
 * decision made where the fact is visible: it reuses `useAdminBeneficiaries().assign` (the same
 * POST, the same cache invalidation) and the same organization picker the pane now renders.
 *
 * ONE DECISION ONLY. The pane remains the place for the SHOW-LEVEL default and for reading the
 * whole assignment list, and the editor links to it rather than growing a second copy of it.
 *
 * ## The freeze, in two places on purpose
 *
 * `20260812100202` refuses to move an assignment once a pledge names it (`PLD02` -> the route's
 * 409). The DATABASE is the authority and the 409 is the backstop that always runs. But a
 * control that looks live and refuses on submit teaches an operator nothing, so a frozen
 * assignment renders disabled WITH THE REASON.
 *
 * WHICH IS THE AUTHORITY, and the answer changed in P6b: the admin route's `freeze_active`,
 * read HERE. It used to be the section's own confirmed-pledge count, and that stopped being
 * safe once a non-production database could LIFT the freeze -- no count a client holds can
 * see that config row, so unlocking the trigger would have left this control disabled and
 * explaining a lock that no longer existed. The `frozen` prop survives as the FALLBACK for
 * the moment before that read answers, because an unknown must never render as unlocked.
 *
 * The read lives in this component rather than in the section because THIS component mounts
 * for admins only. Putting an admin request in the section would fire it on every fan's
 * nomination page and answer it with a 403.
 *
 * ## Copy
 *
 * OPERATOR copy, held here rather than in `nominationPledgeCopy`. That module is the register net
 * for what a FAN reads (d7: no em dash, one term per concept, "released to" not "we donate"), and
 * feeding admin plumbing sentences into it would police the wrong thing and make the net's report
 * about strings no fan will ever see.
 */
export const BENEFICIARY_ADMIN_COPY = {
  set: "Set beneficiary",
  change: "Change",
  editorTitle: "Where this nomination's earmark goes",
  save: "Save beneficiary",
  saving: "Saving",
  manageInAdmin: "Manage in admin",
  /** Only active, 501(c)(3)-verified recipients are assignable, so the list explains itself. */
  eligibilityNote:
    "Only active, 501(c)(3)-verified recipients can be assigned. A nomination with no eligible recipient cannot take pledges.",
  frozen: "This nomination has committed pledges, so its recipient is fixed.",
  loadingOrganizations: "Loading organizations",
  saveFailed: "That beneficiary assignment could not be saved.",
} as const;

interface BeneficiaryAdminIdentity {
  podcastId: string;
  nomineeProfileId: string;
}

export interface NominationBeneficiaryAdminControlProps extends BeneficiaryAdminIdentity {
  /** The organization currently assigned, so the editor opens on it. */
  currentOrganizationId?: string | null;
  /**
   * The section's own conservative prediction, used ONLY until this control's own server read
   * answers. True there is always right (confirmed pledges are a subset of the trigger's
   * predicate); false is never a promise, which is why the 409 is still surfaced verbatim.
   */
  frozen: boolean;
  /** Re-reads the beneficiary so the card updates without a reload. */
  onSaved: () => void;
}

const TRIGGER_CLASS =
  "inline-flex items-center gap-1.5 rounded-full border border-[#342249]/15 bg-white/70 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.1em] text-gray-600 transition-colors hover:border-dld-violet/40 hover:text-dld-violet disabled:cursor-not-allowed disabled:opacity-60 dark:border-white/15 dark:bg-white/[0.06] dark:text-gray-300";

export function NominationBeneficiaryAdminControl({
  podcastId,
  nomineeProfileId,
  frozen: fallbackFrozen,
  currentOrganizationId,
  onSaved,
}: NominationBeneficiaryAdminControlProps) {
  const [open, setOpen] = useState(false);
  const label = currentOrganizationId ? BENEFICIARY_ADMIN_COPY.change : BENEFICIARY_ADMIN_COPY.set;

  // Scoped to THIS nomination, so the route can answer even when no assignment row exists --
  // which is the state an admin most needs to act in, and the one a per-row flag cannot cover.
  const { freezeActive } = useAdminBeneficiaries(podcastId, nomineeProfileId);
  const frozen = freezeActive ?? fallbackFrozen;

  if (frozen) {
    return (
      <div data-beneficiary-admin="frozen" className="space-y-1.5">
        <button type="button" disabled className={TRIGGER_CLASS} aria-describedby="beneficiary-frozen-reason">
          <Lock aria-hidden className="h-3 w-3" />
          {label}
        </button>
        <p id="beneficiary-frozen-reason" className="text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">
          {BENEFICIARY_ADMIN_COPY.frozen}
        </p>
      </div>
    );
  }

  return (
    <div data-beneficiary-admin="editable">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button type="button" className={TRIGGER_CLASS}>
            {currentOrganizationId ? (
              <Pencil aria-hidden className="h-3 w-3" />
            ) : (
              <Plus aria-hidden className="h-3 w-3" />
            )}
            {label}
          </button>
        </PopoverTrigger>
        {/* Anchored to the card, and mounted only while open: the two admin reads inside it are
            requests, and an admin browsing nominations should not fire them on every page. */}
        <PopoverContent align="start" className="w-[22rem] p-4">
          <BeneficiaryEditor
            podcastId={podcastId}
            nomineeProfileId={nomineeProfileId}
            currentOrganizationId={currentOrganizationId}
            onSaved={() => {
              setOpen(false);
              onSaved();
            }}
          />
        </PopoverContent>
      </Popover>
    </div>
  );
}

function BeneficiaryEditor({
  podcastId,
  nomineeProfileId,
  currentOrganizationId,
  onSaved,
}: BeneficiaryAdminIdentity & {
  currentOrganizationId?: string | null;
  onSaved: () => void;
}) {
  const { organizations, isLoading } = useVerifiedOrganizations({ admin: true });
  const { assign } = useAdminBeneficiaries(podcastId);

  const [selected, setSelected] = useState(currentOrganizationId ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSave() {
    if (!selected) return;
    setSaving(true);
    setError(null);
    try {
      await assign({
        podcast_id: podcastId,
        // ALWAYS the nomination's own row. The show-level default is a different decision and
        // it stays in the pane, where the blank nominee field says which one is being made.
        nominee_profile_id: nomineeProfileId,
        organization_id: selected,
      });
      onSaved();
    } catch (failure) {
      // The route's own sentence, verbatim -- including the 409's "this nomination already has
      // pledges, so its recipient is fixed". A generic failure here would leave an operator
      // guessing between a frozen assignment, an ineligible organization and a dropped request.
      setError(failure instanceof Error ? failure.message : BENEFICIARY_ADMIN_COPY.saveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-3">
      <p
        id="beneficiary-editor-title"
        className="text-[11px] font-semibold uppercase tracking-[0.12em] text-gray-500 dark:text-gray-400"
      >
        {BENEFICIARY_ADMIN_COPY.editorTitle}
      </p>

      {isLoading ? (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          {BENEFICIARY_ADMIN_COPY.loadingOrganizations}
        </p>
      ) : (
        <BeneficiaryOrganizationPicker
          organizations={organizations}
          value={selected}
          onChange={setSelected}
          labelledBy="beneficiary-editor-title"
          disabled={saving}
        />
      )}

      <p className="text-[11px] leading-relaxed text-gray-500 dark:text-gray-400">
        {BENEFICIARY_ADMIN_COPY.eligibilityNote}
      </p>

      {error ? (
        <p role="alert" className="text-[13px] leading-relaxed text-red-600 dark:text-red-400">
          {error}
        </p>
      ) : null}

      <div className="flex items-center justify-between gap-3 border-t border-[#342249]/10 pt-3 dark:border-white/10">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={saving || !selected}
          className="inline-flex items-center rounded-full bg-dld-violet px-3.5 py-1.5 text-[13px] font-semibold text-white transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? BENEFICIARY_ADMIN_COPY.saving : BENEFICIARY_ADMIN_COPY.save}
        </button>
        <Link
          href="/admin"
          className="text-[12px] text-gray-500 underline-offset-4 hover:text-dld-violet hover:underline dark:text-gray-400"
        >
          {BENEFICIARY_ADMIN_COPY.manageInAdmin}
        </Link>
      </div>
    </div>
  );
}

/**
 * The same control where there is NO card to hang it on.
 *
 * `NominationBeneficiaryCard` renders only from a READY read, and the state an admin most needs
 * to act on is the opposite one: no beneficiary assigned, so the nomination cannot take a pledge
 * at all. A fan is told nothing in that state, deliberately (absence is not a claim). An admin is
 * shown this, and only an admin: the section mounts it behind the same `isAdmin` the section
 * header's pencil uses.
 */
export function NominationBeneficiaryAdminSlot({
  podcastId,
  nomineeProfileId,
  frozen,
  onSaved,
}: BeneficiaryAdminIdentity & { frozen: boolean; onSaved: () => void }) {
  return (
    <div
      data-beneficiary-admin-slot
      className="flex h-full flex-col justify-center gap-3 rounded-2xl border border-dashed border-[#342249]/20 p-6 dark:border-white/15"
    >
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-gray-500 dark:text-gray-400">
        {BENEFICIARY_ADMIN_COPY.editorTitle}
      </p>
      <p className="text-[13px] leading-relaxed text-gray-500 dark:text-gray-400">
        No recipient is assigned, so this nomination cannot take pledges yet.
      </p>
      <div>
        <NominationBeneficiaryAdminControl
          podcastId={podcastId}
          nomineeProfileId={nomineeProfileId}
          currentOrganizationId={null}
          frozen={frozen}
          onSaved={onSaved}
        />
      </div>
    </div>
  );
}
