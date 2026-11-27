"use client";

import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast as sonnerToast } from "sonner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import explore from "@/components/explore-delphi/explore.module.css";
import h from "@/components/admin/hub/hub.module.css";
import { HUB_COPY } from "@/components/admin/hub/copy";
import { adminHubKeys } from "@/lib/queryKeys";
import { createLiveHubDataSource } from "@/components/admin/hub/data/live";
import { createLiveHubSearchSource } from "@/components/admin/hub/data/liveSearch";
import { hubFetch } from "@/components/admin/hub/data/hubFetch";
import type { HubDataSource, HubEntity, HubSearchSource } from "@/components/admin/hub/types";
import type { NominationPledgeOverride, PledgeSwitchList, PledgeSwitchNomination, PledgeSwitchShow } from "@/lib/pledging/pledgeSwitch";
import { CauseTargetPicker } from "./CauseTargetPicker";
import { NominationPledgeSwitch, nominationPledgeHint } from "./NominationPledgeSwitch";
import type { CauseTarget } from "./adminPledgeModel";

const C = HUB_COPY.pledgeSwitches;
const O = HUB_COPY.overview;
const SWITCHES = "/api/v2/admin/pledges/switches";

function showEntity(row: PledgeSwitchShow): HubEntity {
  return {
    kind: "podcast",
    key: row.podcast_id,
    name: row.name ?? row.podcast_id,
    href: row.slug ? `/podcasts/${row.slug}` : "",
    podcast: { id: row.podcast_id, slug: row.slug ?? "", name: row.name ?? "", imageUrl: row.image_url },
  };
}

function nominationEntity(row: PledgeSwitchNomination): HubEntity {
  const name = `${row.nominee_name ?? "Unnamed nominee"} on ${row.podcast_name ?? "an unnamed show"}`;
  return {
    kind: "nomination",
    key: `${row.podcast_id}:${row.nominee_profile_id}`,
    name,
    href: row.podcast_slug && row.nominee_slug ? `/podcasts/${row.podcast_slug}/guests/${row.nominee_slug}` : "",
    podcast: { id: row.podcast_id, slug: row.podcast_slug ?? "", name: row.podcast_name ?? "", imageUrl: row.podcast_image_url },
    speaker: {
      id: row.nominee_profile_id,
      slug: row.nominee_slug ?? "",
      name: row.nominee_name ?? "",
      xHandle: null,
      imageUrl: row.nominee_image_url,
    },
  };
}

/**
 * /admin Pledges, "Where pledging is on": set a show's switch or a nomination's own setting,
 * and see every show with the switch on and every nomination that overrides its show.
 *
 * NO WRITER OF ITS OWN. It drives the Admin Hub's data source, so a show's switch is written
 * by the page_layout Manage save (savePledgeEnabled) and a nomination's override by PATCH
 * /api/v2/admin/pledges/switches (saveNominationPledgeOverride), the same two writers the
 * hub's Overview uses. The picked target's current state is the hub's own overview read.
 */
export function PledgeSwitchesPane({
  source,
  searchSource,
  loadList,
}: {
  source?: HubDataSource;
  searchSource?: HubSearchSource;
  loadList?: () => Promise<PledgeSwitchList>;
}) {
  // Built once each: a fresh source per render would restart the search's debounce effect.
  const hub = useMemo(() => source ?? createLiveHubDataSource(), [source]);
  const liveSearch = useMemo(() => createLiveHubSearchSource(), []);
  const queryClient = useQueryClient();
  const [target, setTarget] = useState<CauseTarget | null>(null);
  const [saving, setSaving] = useState(false);

  const list = useQuery({
    queryKey: adminHubKeys.pledgeSwitches,
    queryFn: loadList ?? (() => hubFetch<PledgeSwitchList>(SWITCHES)),
    staleTime: 30_000,
  });
  const current = useQuery({
    queryKey: adminHubKeys.overview(target?.entity.key ?? "none"),
    queryFn: () => hub.overview(target!.entity),
    enabled: Boolean(target),
  });

  async function save(write: () => Promise<void>, message: string) {
    if (!target) return;
    setSaving(true);
    try {
      await write();
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: adminHubKeys.pledgeSwitches }),
        queryClient.invalidateQueries({ queryKey: adminHubKeys.overview(target.entity.key) }),
      ]);
      sonnerToast.success(message);
    } catch (err) {
      sonnerToast.error(err instanceof Error ? err.message : O.pledgingSaveFailed);
    } finally {
      setSaving(false);
    }
  }

  const setShow = (value: boolean) =>
    save(() => hub.savePledgeEnabled(target!.entity, value), value ? O.pledgingOnSaved : O.pledgingOffSaved);
  const setOverride = (value: NominationPledgeOverride) =>
    save(() => hub.saveNominationPledgeOverride(target!.entity, value), O.nominationPledging.saved(value));

  const pick = (entity: HubEntity) =>
    setTarget({
      podcastId: entity.podcast!.id,
      nomineeProfileId: entity.kind === "nomination" ? entity.speaker!.id : null,
      entity,
    });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{C.title}</CardTitle>
        <CardDescription>{C.hint}</CardDescription>
      </CardHeader>
      <CardContent>
        {/* Wears the Admin Hub's look (its components), so it sits in the hub's token root;
            the inline style keeps the root from claiming a screen of height or its own paper. */}
        <div
          className={explore.root}
          style={{ minHeight: 0, background: "transparent", display: "flex", flexDirection: "column", gap: 16 }}
          data-pledge-switches
        >
          <span className="text-sm font-medium">{C.targetLabel}</span>
          <CauseTargetPicker
            value={target}
            onChange={setTarget}
            searchSource={searchSource ?? liveSearch}
            lines={{ nomination: C.nominationLine, show: C.showLine }}
          />

          {target && (
            <section className={h.section} aria-label={target.entity.name} data-pledge-switch-target>
              {current.isLoading ? (
                <p className={h.sectionHint}>{HUB_COPY.loading}</p>
              ) : target.nomineeProfileId ? (
                current.data?.nominationPledging ? (
                  <>
                    <NominationPledgeSwitch
                      show={current.data.nominationPledging.show}
                      value={current.data.nominationPledging.override}
                      onChange={setOverride}
                      disabled={saving}
                    />
                    <p className={h.sectionHint}>
                      {nominationPledgeHint(current.data.nominationPledging.show, current.data.nominationPledging.override)}
                    </p>
                  </>
                ) : (
                  <p className={h.sectionHint}>{O.nominationPledging.unknown}</p>
                )
              ) : typeof current.data?.pledgeEnabled === "boolean" ? (
                <>
                  <div className={h.actions}>
                    <button
                      type="button"
                      className={`${current.data.pledgeEnabled ? explore.btnSecondary : explore.btnPrimary} ${h.btnSm}`}
                      onClick={() => setShow(!current.data!.pledgeEnabled)}
                      disabled={saving}
                    >
                      {current.data.pledgeEnabled ? O.pledgingTurnOff : O.pledgingTurnOn}
                    </button>
                  </div>
                  <p className={h.sectionHint}>{current.data.pledgeEnabled ? C.showOn : C.showOff}</p>
                </>
              ) : (
                <p className={h.sectionHint}>{C.showUnknown}</p>
              )}
            </section>
          )}

          {list.error ? (
            <p className={h.sectionHint} role="alert">
              {list.error instanceof Error ? list.error.message : O.pledgingSaveFailed}
            </p>
          ) : list.data ? (
            <>
              <section aria-labelledby="pledge-switches-shows" className="flex flex-col gap-2" data-pledge-switches-shows>
                <h4 id="pledge-switches-shows" className="text-sm font-medium">{C.showsTitle}</h4>
                {list.data.shows.length === 0 ? (
                  <p className={h.sectionHint}>{C.showsEmpty}</p>
                ) : (
                  list.data.shows.map((row) => (
                    <div key={row.podcast_id} className={h.row}>
                      <div className={h.rowBody}>
                        <p className={h.rowTitle}>{row.name ?? row.podcast_id}</p>
                      </div>
                      <div className={h.actions}>
                        <button type="button" className={`${explore.btnSecondary} ${h.btnSm}`} onClick={() => pick(showEntity(row))}>
                          {C.edit}
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </section>
              <section aria-labelledby="pledge-switches-nominations" className="flex flex-col gap-2" data-pledge-switches-nominations>
                <h4 id="pledge-switches-nominations" className="text-sm font-medium">{C.nominationsTitle}</h4>
                {list.data.nominations.length === 0 ? (
                  <p className={h.sectionHint}>{C.nominationsEmpty}</p>
                ) : (
                  list.data.nominations.map((row) => {
                    const entity = nominationEntity(row);
                    return (
                      <div key={entity.key} className={h.row}>
                        <div className={h.rowBody}>
                          <p className={h.rowTitle}>{entity.name}</p>
                          <p className={h.rowMeta}>{C.rowState(row.override, row.show_pledge_enabled)}</p>
                        </div>
                        <div className={h.actions}>
                          <button type="button" className={`${explore.btnSecondary} ${h.btnSm}`} onClick={() => pick(entity)}>
                            {C.edit}
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </section>
              {list.data.truncated && <p className={h.sectionHint}>{C.truncated}</p>}
            </>
          ) : (
            <p className={h.sectionHint}>{HUB_COPY.loading}</p>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
