"use client";

import React from "react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "@/components/admin/hub/hub.module.css";
import { HUB_COPY } from "@/components/admin/hub/copy";
import { HubEntitySearch } from "@/components/admin/hub/HubEntitySearch";
import { HubEntityMark } from "@/components/admin/hub/HubEntityMark";
import type { HubSearchSource } from "@/components/admin/hub/types";
import { causeTargetFromEntity, type CauseTarget } from "./adminPledgeModel";

const T = HUB_COPY.causes.target;
/** Causes belong to a nomination or to a show (its default), never to a speaker alone. */
const TARGET_KINDS = ["nomination", "podcast"] as const;

/**
 * WHERE THE /admin PLEDGES PANE WRITES A CAUSE, picked by name instead of typed as two UUIDs.
 *
 * ONE SEARCH PATH: the hub's `HubEntitySearch` over `createLiveHubSearchSource`, which reads
 * the same three endpoints the cmd+k overlay reads (`/api/v2/podcasts?search=`,
 * `/api/v2/profiles/search`, `/api/v2/search/nominations`). The overlay's own fetches are
 * inline in a 1,000-line island and return no reusable source; the hub's source is that
 * same search already factored out, and its nomination mapping keys on the nominee's
 * PROFILE id (it drops a legacy row it cannot address rather than falling back to a
 * handle), which is what the beneficiaries route takes and what an X-less nominee has.
 *
 * Wears the hub's look, so it renders inside the caller's explore-delphi `.root`.
 */
export function CauseTargetPicker({
  value,
  onChange,
  searchSource,
  lines,
}: {
  value: CauseTarget | null;
  onChange: (target: CauseTarget | null) => void;
  searchSource: HubSearchSource;
  /** What the picked row says it is for. Defaults to the causes wording. */
  lines?: { nomination: string; show: string };
}) {
  if (!value) {
    return (
      <HubEntitySearch
        source={searchSource}
        kinds={TARGET_KINDS}
        placeholder={T.placeholder}
        actionLabel={T.pick}
        onPick={(entity) => {
          const target = causeTargetFromEntity(entity);
          if (target) onChange(target);
        }}
      />
    );
  }

  return (
    <div className={h.row} data-cause-target={value.nomineeProfileId ? "nomination" : "show"}>
      <HubEntityMark entity={value.entity} />
      <div className={h.rowBody}>
        <p className={h.rowTitle}>{value.entity.name}</p>
        <p className={h.rowMeta}>
          {value.nomineeProfileId ? (lines?.nomination ?? T.nominationLine) : (lines?.show ?? T.showLine)}
        </p>
      </div>
      <div className={h.actions}>
        <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} onClick={() => onChange(null)}>
          {T.change}
        </button>
      </div>
    </div>
  );
}
