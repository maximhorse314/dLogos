// components/admin/HubAdminSection.tsx
"use client";
import React, { useState } from "react";
import e from "@/components/explore-delphi/explore.module.css";
import { AdminHubModal } from "@/components/admin/hub/AdminHubModal";
import { HubEntitySearch } from "@/components/admin/hub/HubEntitySearch";
import type { HubDataSource, HubEntity, HubSearchSource, HubSectionId } from "@/components/admin/hub/types";

interface Props { dataSource: HubDataSource; searchSource: HubSearchSource }

/**
 * The /admin → Hub tab (spec §2.2): search an entity, then the hub inline.
 *
 * Mounted by `components/admin/HubAdminTab.tsx` (the live sources) from
 * pages/admin/index.tsx, a button in BOTH tab bars per g144, and by the
 * prototype route with the mock ones. It takes both sources as props precisely
 * so it does not care which.
 *
 * NO `?tab=hub` DEEP LINK: `activeTab` on that page is plain component state
 * for all seventeen tabs, so giving this one a URL would be the only tab whose
 * address means anything — a query-synced tab bar is its own change.
 */
export function HubAdminSection({ dataSource, searchSource }: Props) {
  const [entity, setEntity] = useState<HubEntity | null>(null);
  const [section, setSection] = useState<HubSectionId>("overview");
  return (
    <div className={e.root} style={{ display: "flex", flexDirection: "column", gap: 20 }}>
      <HubEntitySearch source={searchSource} onPick={(en) => { setEntity(en); setSection("overview"); }} />
      {entity && (
        <AdminHubModal entity={entity} source={dataSource} mode="inline" open section={section} onClose={() => setEntity(null)} onSectionChange={setSection} />
      )}
    </div>
  );
}
