// components/admin/hub/sections/CausesSection.tsx
"use client";
import React from "react";
import { toast } from "sonner";
import e from "@/components/explore-delphi/explore.module.css";
import { ADMIN_PLEDGE_ORGANIZATIONS_HREF } from "@/lib/admin/adminLinks";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { hubRejectMessage } from "../logic";
import { useHubData } from "../HubDataSourceContext";
import { useHubFlowGuard } from "../HubFlowGuardContext";
import { useHubCauseMutation, useHubCauseOrganizations, useHubCauses, useHubOverview } from "../useHubQueries";
import { HubRead } from "../HubRead";
import { CauseSlotList } from "../CauseSlotList";
import { causeSlotsFor } from "@/components/admin/pledges/adminPledgeModel";
import type { HubCause, HubCauseInput, HubCauseOrganization, HubCauses } from "../types";
import type { BeneficiaryChosenBy } from "@/interfaces/pledge";

const C = HUB_COPY.causes;

/**
 * Causes: the up-to-three organizations a fan can pledge to.
 *
 * On a PODCAST these are the show's default causes (rows with no nominee): every
 * nomination on the show that sets none of its own falls back to them. On a NOMINATION
 * they are its own, which replace the show's; "Use the show's causes" removes them so it
 * falls back again (Brian, 2026-10-08). The resolver already reads nomination, then show,
 * then the global default.
 *
 * Nomination and podcast entities, dLogos admins only (access.ts): the writes go through
 * `/api/v2/admin/pledges/beneficiaries`, which is `requireAdmin`, the same route and the
 * same rows as the /admin Pledges pane. The nomination is the hub's entity, so there is
 * nothing to search for here.
 *
 * Every write reports through a toast: our own sentence on success, the route's own
 * `message` on a refusal (a frozen cause, an organization already in another slot), never
 * a generic line over a specific one. A save also marks the hub to reload the page on
 * close, so the Pledges section shows the change (the nomination page renders per request).
 */
export function CausesSection() {
  const { entity } = useHubData();
  const causes = useHubCauses();
  // The nomination's own pledging override (Overview's Pledging setting) beats the show's
  // switch the causes read reports. Unset or unread, the show's switch stands.
  const overview = useHubOverview();
  const organizations = useHubCauseOrganizations();
  const mutation = useHubCauseMutation();
  const { reportSaved } = useHubFlowGuard();

  const isShow = entity.kind === "podcast";
  const podcastId = entity.podcast?.id ?? "";
  // A podcast addresses its default rows, which carry no nominee.
  const profileId = isShow ? null : entity.speaker?.id ?? null;
  const names = { speakerName: isShow ? null : entity.speaker?.name, showName: entity.podcast?.name };
  const [switching, setSwitching] = React.useState(false);

  async function run(op: Parameters<typeof mutation.mutateAsync>[0], success: string): Promise<boolean> {
    try {
      await mutation.mutateAsync(op);
      reportSaved("causes");
      toast.success(success);
      return true;
    } catch (err) {
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
      return false;
    }
  }

  const onAdd = (input: HubCauseInput) => run({ kind: "save", input }, C.added(input.position));
  const onChangeChosenBy = (cause: HubCause, chosenBy: BeneficiaryChosenBy) =>
    run(
      { kind: "save", input: { position: cause.position ?? 1, organizationId: cause.organization_id, chosenBy } },
      C.chosenBySaved,
    );
  const onRemove = (cause: HubCause) => run({ kind: "remove", causeId: cause.id }, C.removed);

  /**
   * Falls back to the show's causes by removing this nomination's own, one at a time, and
   * stops at the first refusal (a cause pledges name is frozen): the route's sentence says
   * which, and the causes already removed stay removed, which the list then shows.
   */
  async function fallBackToShowCauses(own: HubCause[]) {
    setSwitching(true);
    try {
      for (const cause of own) await mutation.mutateAsync({ kind: "remove", causeId: cause.id });
      reportSaved("causes");
      toast.success(C.usingShow);
    } catch (err) {
      reportSaved("causes");
      toast.error(hubRejectMessage(err, HUB_COPY.actionFailed));
    } finally {
      setSwitching(false);
    }
  }

  const pledgeNotices = (data: HubCauses, pledgeOverride: boolean | null) => (
    <>
      {pledgeOverride === false && <div className={`${h.notice} ${h.noticeWarn}`}>{C.pledgesOffNomination}</div>}
      {pledgeOverride === null && data.pledgeEnabled === false && <div className={`${h.notice} ${h.noticeWarn}`}>{C.pledgesOff}</div>}
      {pledgeOverride === null && data.pledgeEnabled === null && <p className={h.sectionHint}>{C.pledgesUnknown}</p>}
    </>
  );
  const slots = (data: HubCauses, list: HubCauseOrganization[]) => (
    <CauseSlotList
      slots={causeSlotsFor(data.causes, podcastId, profileId)}
      organizations={list}
      names={names}
      scope={isShow ? "show" : "nomination"}
      onAdd={onAdd}
      onChangeChosenBy={onChangeChosenBy}
      onRemove={onRemove}
    />
  );

  return (
    <section className={h.section} aria-labelledby="hub-causes-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-causes-title" className={e.sectionTitle}>{C.title}</h3>
      </div>
      <p className={h.sectionHint}>{isShow ? C.showHint : C.hint}</p>
      <p className={h.sectionHint}>
        {C.importLead}{" "}
        <a href={ADMIN_PLEDGE_ORGANIZATIONS_HREF} target="_blank" rel="noopener noreferrer" className="font-semibold underline underline-offset-2">
          {C.importLink}
        </a>
        {C.importTail}
      </p>
      <HubRead read={causes}>
        {(data) => (
          <>
            <HubRead read={overview} quiet fallback={pledgeNotices(data, null)}>
              {(o) => pledgeNotices(data, o.nominationPledging?.override ?? null)}
            </HubRead>
            {isShow && data.nominationsWithOwnCauses > 0 && (
              <p className={h.sectionHint}>{C.showOverrides(data.nominationsWithOwnCauses)}</p>
            )}
            {!isShow && data.causes.length > 0 && data.showDefaults.length > 0 && (
              <div>
                <button
                  type="button"
                  className={e.btnSecondary}
                  disabled={switching}
                  onClick={() => void fallBackToShowCauses(data.causes)}
                >
                  {switching ? C.usingShowBusy : C.useShow}
                </button>
              </div>
            )}
            {!isShow && data.causes.length === 0 && (
              <p className={h.sectionHint}>
                {data.showDefaults.length > 0
                  ? C.fallbackShow(
                      [...data.showDefaults]
                        .sort((a, b) => (a.position ?? 1) - (b.position ?? 1))
                        .map((row) => row.organization_name_snapshot ?? row.organization_id)
                        .join(", "),
                    )
                  : C.fallbackGlobal}
              </p>
            )}
            {/* The organizations' failure is stated once; the slots still render (nothing to add from). */}
            <HubRead read={organizations} fallback={null}>{() => null}</HubRead>
            <HubRead read={organizations} quiet fallback={slots(data, [])}>
              {(list) => slots(data, list)}
            </HubRead>
          </>
        )}
      </HubRead>
    </section>
  );
}
