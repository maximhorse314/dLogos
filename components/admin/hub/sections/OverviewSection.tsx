// components/admin/hub/sections/OverviewSection.tsx
"use client";
import React, { useState } from "react";
import { toast } from "sonner";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import { useHubOverview, useHubSeeding, useInvalidateHub } from "../useHubQueries";
import { HubRead } from "../HubRead";
import { TimeAgoDisplay } from "@/components/ui/atoms/TimeAgoDisplay";
import { NotesSection } from "./NotesSection";
import { LinksPanel } from "./LinksPanel";
import { ManagersPanel } from "./ManagersPanel";
import { ProfileViewOverridePicker } from "@/components/admin/ui/shared/ProfileViewOverridePicker";
import { useHubSectionAvailable } from "../access";
import type { HubNominationPledging, HubProfileView, HubSectionId, HubStat } from "../types";
import type { NominationPledgeOverride } from "@/lib/pledging/pledgeSwitch";
import { NominationPledgeSwitch, nominationPledgeHint } from "@/components/admin/pledges/NominationPledgeSwitch";

/**
 * Speaker-only: which view renders at this profile's URL, and an admin's
 * override. Writes through the same section the Manage page's Page Layout
 * card uses (see live.ts's saveProfileView) — one place this field is set.
 */
function ProfileViewSection({ current }: { current: HubProfileView }) {
  const { source, entity } = useHubData();
  const invalidate = useInvalidateHub();
  const [saving, setSaving] = useState(false);

  async function onChange(value: HubProfileView) {
    setSaving(true);
    try {
      await source.saveProfileView(entity, value);
      await invalidate();
      toast.success(HUB_COPY.overview.profileViewSaved);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : HUB_COPY.overview.profileViewSaveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={h.section} aria-labelledby="hub-display-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-display-title" className={e.sectionTitle}>{HUB_COPY.overview.displayTitle}</h3>
      </div>
      <p className={h.sectionHint}>{HUB_COPY.overview.displayHint}</p>
      <ProfileViewOverridePicker value={current} onChange={onChange} disabled={saving} />
    </section>
  );
}

/**
 * Podcast-only, and first on the Overview: the show's pledging switch
 * (`podcasts.page_config.pledge_enabled`, on for every nomination on the show).
 * Writes through the Page Layout section (see live.ts's savePledgeEnabled), the
 * same field the Manage page's "Enable pledges" toggle sets.
 */
function PledgingSection({ current, isDefault }: { current: boolean | null; isDefault: boolean }) {
  const { source, entity } = useHubData();
  const invalidate = useInvalidateHub();
  const [saving, setSaving] = useState(false);
  const copy = HUB_COPY.overview;

  async function setPledging(value: boolean) {
    setSaving(true);
    try {
      await source.savePledgeEnabled(entity, value);
      await invalidate();
      toast.success(value ? copy.pledgingOnSaved : copy.pledgingOffSaved);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : copy.pledgingSaveFailed);
    } finally {
      setSaving(false);
    }
  }

  const on = current === true;
  return (
    <section className={h.section} aria-labelledby="hub-pledging-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-pledging-title" className={e.sectionTitle}>{copy.pledgingTitle}</h3>
        <div className={h.actions}>
          <button
            type="button"
            className={`${on ? e.btnSecondary : e.btnPrimary} ${h.btnSm}`}
            onClick={() => setPledging(!on)}
            disabled={saving}
          >
            {on ? copy.pledgingTurnOff : copy.pledgingTurnOn}
          </button>
        </div>
      </div>
      <p className={h.sectionHint}>
        {current === null
          ? copy.pledgingUnknown
          : isDefault
            ? on
              ? copy.pledgingOnByDefault
              : copy.pledgingOffByDefault
            : on
              ? copy.pledgingOn
              : copy.pledgingOff}
      </p>
    </section>
  );
}

/**
 * Nomination-only, admins only, and first on the Overview: this nomination's own pledging
 * setting (`podcast_nomination_metadata.pledge_enabled`). Use show / On / Off, where "Use
 * show" says what the show is set to. Writes through PATCH /api/v2/admin/pledges/switches
 * (see live.ts's saveNominationPledgeOverride), the setting's one writer.
 */
function NominationPledgingSection({ current }: { current: HubNominationPledging | null }) {
  const { source, entity } = useHubData();
  const invalidate = useInvalidateHub();
  const [saving, setSaving] = useState(false);
  const copy = HUB_COPY.overview;

  async function choose(value: NominationPledgeOverride) {
    setSaving(true);
    try {
      await source.saveNominationPledgeOverride(entity, value);
      await invalidate();
      toast.success(copy.nominationPledging.saved(value));
    } catch (err) {
      toast.error(err instanceof Error ? err.message : copy.pledgingSaveFailed);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={h.section} aria-labelledby="hub-pledging-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-pledging-title" className={e.sectionTitle}>{copy.pledgingTitle}</h3>
        {current && (
          <NominationPledgeSwitch show={current.show} value={current.override} onChange={choose} disabled={saving} />
        )}
      </div>
      <p className={h.sectionHint}>
        {current ? nominationPledgeHint(current.show, current.override) : copy.nominationPledging.unknown}
      </p>
    </section>
  );
}

function StatCell({ stat }: { stat: HubStat }) {
  const unknown = stat.value === null;
  const isText = typeof stat.value === "string";
  const shown = unknown ? HUB_COPY.unknown : typeof stat.value === "number" ? stat.value.toLocaleString("en-US") : stat.value;
  return (
    <div className={h.statCell} data-testid="hub-stat">
      <span
        className={`${h.statValue} ${isText ? h.statValueText : ""} ${unknown ? h.statValueUnknown : ""}`}
        title={typeof shown === "string" ? shown : undefined}
      >{shown}</span>
      <span className={h.statLabel}>{stat.label}</span>
    </div>
  );
}

export function OverviewSection({ onGoToSection }: { onGoToSection: (s: HubSectionId) => void }) {
  const { entity, viewer } = useHubData();
  const overview = useHubOverview();
  const seeding = useHubSeeding();
  // Seed/Manage are Hub-native rail sections now (see seedManageContext.ts) —
  // these buttons just switch the rail, same as Share Cards' and Composer's
  // cross-section links, not a pencil-driven `tools.open()` call. Shown exactly
  // when the rail shows the section (access.ts).
  const canSeed = useHubSectionAvailable("seed");
  const canManage = useHubSectionAvailable("manage");

  return (
    <>
      {/* The switches render once the overview answers; its failure is stated in the snapshot below. */}
      {entity.kind === "podcast" && (
        <HubRead read={overview} fallback={null} quiet>
          {(data) => <PledgingSection current={data.pledgeEnabled ?? null} isDefault={data.pledgeEnabledIsDefault === true} />}
        </HubRead>
      )}
      {/* Admins only, like the Causes section: the override decides where pledges are taken. */}
      {entity.kind === "nomination" && viewer === "admin" && (
        <HubRead read={overview} fallback={null} quiet>
          {(data) => <NominationPledgingSection current={data.nominationPledging ?? null} />}
        </HubRead>
      )}

      <section className={h.section} aria-labelledby="hub-momentum-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-momentum-title" className={e.sectionTitle}>{HUB_COPY.overview.snapshotTitle}</h3>
        </div>
        {/* The two reads fail independently, so they say so independently: a dead
            momentum read must not blank the seeding strip that did answer. */}
        <HubRead read={overview}>
          {(data) => (
            <>
              <div className={h.stats}>{data.stats.map((s) => <StatCell key={s.id} stat={s} />)}</div>
              {data.lastPost && (
                <p className={h.sectionHint}>
                  {HUB_COPY.overview.lastPost}: {data.lastPost.label}, <TimeAgoDisplay timestamp={data.lastPost.postedAt} />
                </p>
              )}
            </>
          )}
        </HubRead>
      </section>

      <section className={h.section} aria-labelledby="hub-seeding-title">
        <div className={e.sectionHeadRow}>
          <h3 id="hub-seeding-title" className={e.sectionTitle}>{HUB_COPY.overview.seedingTitle}</h3>
          <div className={h.actions}>
            {canSeed && (
              <button type="button" className={`${e.btnPrimary} ${h.btnSm}`} onClick={() => onGoToSection("seed")}>{HUB_COPY.overview.seedButton}</button>
            )}
            {canManage && (
              <button type="button" className={`${e.btnSecondary} ${h.btnSm}`} onClick={() => onGoToSection("manage")}>{HUB_COPY.overview.manageButton}</button>
            )}
          </div>
        </div>
        <HubRead read={seeding}>
          {(seedingData) => (
          <>
            <div className={h.actions}>
              {seedingData.sections.map((s) => (
                <span key={s.id} className={`${h.chip} ${s.seeded ? h.chipOk : ""}`}>
                  {/* isolated span so exact-text queries can target the status word alone */}
                  {s.label}: <span>{s.seeded ? HUB_COPY.overview.seedingSeeded : HUB_COPY.overview.seedingNotSeeded}</span>
                </span>
              ))}
            </div>
            <p className={h.sectionHint}>
              {seedingData.lastSeededAt ? (
                <>{HUB_COPY.overview.seedingLast}: <TimeAgoDisplay timestamp={seedingData.lastSeededAt} /></>
              ) : (
                HUB_COPY.overview.seedingNever
              )}
            </p>
          </>
          )}
        </HubRead>
      </section>

      {entity.kind === "speaker" && (
        <HubRead read={overview} fallback={null} quiet>
          {(data) => <ProfileViewSection current={data.profileView ?? null} />}
        </HubRead>
      )}

      {entity.kind === "podcast" && <ManagersPanel />}
      <NotesSection />
      <LinksPanel />
    </>
  );
}
