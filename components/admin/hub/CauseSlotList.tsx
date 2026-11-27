// components/admin/hub/CauseSlotList.tsx
"use client";
import React, { useId, useMemo, useState } from "react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "./hub.module.css";
import { HUB_COPY } from "./copy";
import { BeneficiaryOrganizationPicker } from "@/components/admin/pledges/BeneficiaryOrganizationPicker";
import { causeChosenBy, type CauseSlot } from "@/components/admin/pledges/adminPledgeModel";
import { beneficiaryChosenByLabel } from "@/lib/nomination/nominationPledgeCopy";
import {
  organizationDisplayName,
  organizationInitials,
  organizationLogoUrl,
} from "@/lib/pledging/organizationLogo";
import {
  BENEFICIARY_CHOSEN_BY_VALUES,
  type BeneficiaryChosenBy,
  type VerifiedOrganization,
} from "@/interfaces/pledge";
import type { HubCause, HubCauseInput } from "./types";

const C = HUB_COPY.causes;

export interface CauseSlotListProps {
  /** One target's slots, from `causeSlotsFor`. */
  slots: CauseSlot[];
  /** The admin directory: logos for filled slots, and what the add picker offers. */
  organizations: readonly VerifiedOrganization[];
  /** Names "Chosen by" after the people on this nomination ("Chosen by Michael Saylor"). */
  names?: { speakerName?: string | null; showName?: string | null };
  /** `show` when these are a podcast's default causes: the remove warning names the show's nominations. */
  scope?: "show" | "nomination";
  /**
   * Each handler resolves `true` once the write landed. The CALLER says what happened (it
   * owns the toast and the route's sentence); this list only decides what stays open.
   * A list given none of them is read-only, which is how the /admin pane previews a
   * target's slots before its own form saves.
   */
  onAdd?: (input: HubCauseInput) => Promise<boolean>;
  onChangeChosenBy?: (cause: HubCause, chosenBy: BeneficiaryChosenBy) => Promise<boolean>;
  onRemove?: (cause: HubCause) => Promise<boolean>;
}

/**
 * A nomination's (or a show's) cause slots, 1 to 3. Shared by the Admin Hub's Causes
 * section and the /admin Pledges pane so both show one picture of the same rows.
 *
 * Wears the hub's look, so it needs an explore-delphi `.root` ancestor for its tokens
 * (the hub has one; the pane wraps its preview in one).
 *
 * WHAT THE SERVER DECIDES, THIS ONLY SHOWS: frozen (`freeze_active`, the trigger's own
 * predicate plus the non-production override) and eligible (`organization_eligible`).
 * Remove is disabled on a frozen cause with the reason beside it, and the route's 409 is
 * still the backstop. Chosen by stays editable on a frozen cause: the freeze guards the
 * organization a pledge names, not the label.
 */
export function CauseSlotList({ slots, organizations, names, scope = "nomination", onAdd, onChangeChosenBy, onRemove }: CauseSlotListProps) {
  const idPrefix = useId();
  const [editing, setEditing] = useState<number | null>(null);
  const [draft, setDraft] = useState<{ organizationId: string; chosenBy: BeneficiaryChosenBy }>({
    organizationId: "",
    chosenBy: "dlogos",
  });
  const [busy, setBusy] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);

  const byId = useMemo(() => new Map(organizations.map((org) => [org.id, org])), [organizations]);
  // An organization can sit in one slot per nomination (the route answers 23505 otherwise),
  // so the add picker does not offer the ones already here.
  const taken = useMemo(() => new Set(slots.flatMap((s) => (s.cause ? [s.cause.organization_id] : []))), [slots]);
  const offered = useMemo(() => organizations.filter((org) => !taken.has(org.id)), [organizations, taken]);

  const chosenByLabel = (value: BeneficiaryChosenBy) => beneficiaryChosenByLabel(value, names ?? {});
  const causeName = (cause: HubCause) => {
    const org = byId.get(cause.organization_id);
    return org ? organizationDisplayName(org) : cause.organization_name_snapshot ?? cause.organization_id;
  };

  function openEditor(position: number) {
    setEditing(position);
    setDraft({ organizationId: "", chosenBy: "dlogos" });
  }

  async function save(position: number) {
    if (!onAdd || !draft.organizationId) return;
    setBusy(`add-${position}`);
    try {
      if (await onAdd({ position, organizationId: draft.organizationId, chosenBy: draft.chosenBy })) setEditing(null);
    } finally {
      setBusy(null);
    }
  }

  async function changeChosenBy(cause: HubCause, value: BeneficiaryChosenBy) {
    if (!onChangeChosenBy) return;
    setBusy(`chosen-${cause.id}`);
    try {
      await onChangeChosenBy(cause, value);
    } finally {
      setBusy(null);
    }
  }

  async function remove(cause: HubCause) {
    if (!onRemove) return;
    setConfirming(null);
    setBusy(`remove-${cause.id}`);
    try {
      await onRemove(cause);
    } finally {
      setBusy(null);
    }
  }

  return (
    <ul className={h.list} style={{ listStyle: "none", margin: 0, padding: 0 }}>
      {slots.map(({ position, cause }) => {
        const chosenById = `${idPrefix}-chosen-${position}`;
        const orgLabelId = `${idPrefix}-org-${position}`;

        if (!cause) {
          const open = editing === position && Boolean(onAdd);
          return (
            <li key={position} className={h.row} data-testid="hub-cause-slot" data-slot={position}>
              <span
                aria-hidden
                className="flex h-10 w-10 flex-none items-center justify-center rounded-md border border-dashed border-[#342249]/25 text-sm text-gray-400 dark:border-white/25"
              >
                {position}
              </span>
              <div className={h.rowBody}>
                <p className={h.rowMeta}>{C.slot(position)}</p>
                {!open && <p className={h.rowText}>{C.empty}</p>}
                {open && (
                  <div className="flex flex-col gap-3">
                    <label className={h.fieldGroup}>
                      <span className={h.fieldLabel}>{C.chosenByLabel}</span>
                      <select
                        className={h.field}
                        style={{ maxWidth: 320 }}
                        aria-label={`${C.chosenByLabel}, slot ${position}`}
                        value={draft.chosenBy}
                        onChange={(ev) => setDraft((d) => ({ ...d, chosenBy: ev.target.value as BeneficiaryChosenBy }))}
                      >
                        {BENEFICIARY_CHOSEN_BY_VALUES.map((value) => (
                          <option key={value} value={value}>{chosenByLabel(value)}</option>
                        ))}
                      </select>
                    </label>
                    <div className={h.fieldGroup}>
                      <span id={orgLabelId} className={h.fieldLabel}>{C.organizationLabel}</span>
                      {offered.length === 0 ? (
                        <p className={h.sectionHint}>{C.noOrganizations}</p>
                      ) : (
                        <BeneficiaryOrganizationPicker
                          organizations={offered}
                          value={draft.organizationId}
                          onChange={(organizationId) => setDraft((d) => ({ ...d, organizationId }))}
                          labelledBy={orgLabelId}
                          disabled={busy === `add-${position}`}
                        />
                      )}
                    </div>
                    <div className={h.actions}>
                      <button
                        type="button"
                        className={`${e.btnPrimary} ${h.btnSm}`}
                        disabled={!draft.organizationId || busy === `add-${position}`}
                        title={draft.organizationId ? undefined : C.pickOrganization}
                        onClick={() => void save(position)}
                      >
                        {busy === `add-${position}` ? C.saving : C.save}
                      </button>
                      <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} onClick={() => setEditing(null)}>
                        {C.cancel}
                      </button>
                    </div>
                  </div>
                )}
              </div>
              {onAdd && !open && (
                <div className={h.actions}>
                  <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} onClick={() => openEditor(position)}>
                    {C.add}
                  </button>
                </div>
              )}
            </li>
          );
        }

        const name = causeName(cause);
        const org = byId.get(cause.organization_id);
        const logo = organizationLogoUrl(org?.image_url);
        const chosenBy = causeChosenBy(cause);
        const namedBy = cause.committed_pledge_count ?? 0;
        const removing = busy === `remove-${cause.id}`;

        return (
          <li key={position} className={h.row} data-testid="hub-cause-slot" data-slot={position}>
            <span className="flex h-10 w-10 flex-none items-center justify-center overflow-hidden rounded-md border border-[#342249]/10 bg-white dark:border-white/10">
              {logo ? (
                /* eslint-disable-next-line @next/next/no-img-element */
                <img src={logo} alt="" loading="lazy" className="h-full w-full object-contain" />
              ) : (
                <span aria-hidden className="text-[11px] font-semibold text-gray-500">
                  {organizationInitials(name)}
                </span>
              )}
            </span>
            <div className={h.rowBody}>
              <p className={h.rowMeta}>{C.slot(position)}</p>
              <p className={h.rowTitle}>{name}</p>
              <div className={h.actions}>
                {cause.freeze_active && (
                  <span className={`${h.chip} ${h.chipWarn}`}>{C.frozenBy(cause.committed_pledge_count)}</span>
                )}
                {!cause.freeze_active && namedBy > 0 && (
                  <span className={h.chip}>{C.namedUnlocked(namedBy)}</span>
                )}
                {!cause.organization_eligible && (
                  <span className={`${h.chip} ${h.chipDanger}`}>{C.notEligible}</span>
                )}
              </div>
              {onChangeChosenBy ? (
                <select
                  id={chosenById}
                  className={h.field}
                  style={{ maxWidth: 320 }}
                  aria-label={`${C.chosenByLabel}, slot ${position}`}
                  value={chosenBy}
                  disabled={busy === `chosen-${cause.id}`}
                  onChange={(ev) => void changeChosenBy(cause, ev.target.value as BeneficiaryChosenBy)}
                >
                  {BENEFICIARY_CHOSEN_BY_VALUES.map((value) => (
                    <option key={value} value={value}>{chosenByLabel(value)}</option>
                  ))}
                </select>
              ) : (
                <p className={h.rowMeta}>{chosenByLabel(chosenBy)}</p>
              )}
              {!cause.organization_eligible && <p className={h.rowMeta}>{C.notEligibleHint}</p>}
              {onRemove && cause.freeze_active && <p className={h.rowMeta}>{C.frozenHint}</p>}
              {confirming === cause.id && <p className={h.rowMeta} aria-live="polite">{scope === "show" ? C.confirmRemoveShow(name) : C.confirmRemove(name)}</p>}
            </div>
            {onRemove && (
              <div className={h.actions}>
                {confirming === cause.id ? (
                  <>
                    <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} onClick={() => setConfirming(null)}>
                      {C.cancel}
                    </button>
                    <button
                      type="button"
                      className={`${e.btnSecondary} ${h.btnSm} ${h.btnDanger}`}
                      aria-label={`Confirm remove ${name}`}
                      onClick={() => void remove(cause)}
                    >
                      {C.remove}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className={`${e.btnSecondary} ${h.btnSm}`}
                    aria-label={`${C.remove} ${name}`}
                    disabled={cause.freeze_active || removing}
                    title={cause.freeze_active ? C.frozenHint : undefined}
                    onClick={() => setConfirming(cause.id)}
                  >
                    {removing ? C.removing : C.remove}
                  </button>
                )}
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
