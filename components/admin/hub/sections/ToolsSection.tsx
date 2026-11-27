// components/admin/hub/sections/ToolsSection.tsx
"use client";
import React from "react";
import e from "@/components/explore-delphi/explore.module.css";
import h from "../hub.module.css";
import { HUB_COPY } from "../copy";
import { useHubData } from "../HubDataSourceContext";
import type { HubToolGroup } from "../types";
import { SpinPairingsPanel } from "./SpinPairingsPanel";

const GROUPS: HubToolGroup[] = ["content", "people", "votes", "toggles"];

/**
 * The pencil's items, re-homed (spec §9). Each button opens the same modal it always did. Below them, the
 * hub-native site-wide tools, for dLogos admins only (a podcast manager runs one show, not the site).
 */
export function ToolsSection() {
  const { source, entity, viewer } = useHubData();
  const caps = source.tools(entity);
  return (
    <section className={h.section} aria-labelledby="hub-tools-title">
      <div className={e.sectionHeadRow}>
        <h3 id="hub-tools-title" className={e.sectionTitle}>{HUB_COPY.sections.tools}</h3>
      </div>
      {caps.tools.length === 0 && <p className={h.fieldLabel}>{HUB_COPY.tools.none}</p>}
      {GROUPS.map((g) => {
        const tools = caps.tools.filter((t) => t.group === g);
        if (tools.length === 0) return null;
        return (
          <div key={g} className={h.toolGroup}>
            <p className={h.fieldLabel}>{HUB_COPY.tools.groups[g]}</p>
            <div className={h.toolGrid}>
              {tools.map((t) => (
                <button key={t.id} type="button" className={h.toolBtn} onClick={() => caps.open(t.id)}>
                  <span className={h.toolLabel}>{t.label}</span>
                  <span className={h.toolDesc}>{t.description}</span>
                </button>
              ))}
            </div>
          </div>
        );
      })}
      {viewer === "admin" && (
        <div className={h.toolGroup}>
          <p className={h.fieldLabel}>{HUB_COPY.tools.groups.site}</p>
          <SpinPairingsPanel />
        </div>
      )}
    </section>
  );
}
