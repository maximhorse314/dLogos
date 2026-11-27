// components/admin/hub/AdminHubModal.tsx
"use client";
import React, { useCallback, useEffect, useState } from "react";
import { clearResources } from "./data/hubResource";
import dynamic from "next/dynamic";
import { HubShell } from "./HubShell";
import { HubDataSourceProvider } from "./HubDataSourceContext";
import { HubDraftProvider } from "./HubDraftContext";
import { HubFlowGuardProvider, useHubFlowGuard } from "./HubFlowGuardContext";
import { OverviewSection } from "./sections/OverviewSection";
import { ShareCardsSection } from "./sections/ShareCardsSection";
import { MilestonesSection } from "./sections/MilestonesSection";
import { ComposerSection } from "./sections/ComposerSection";
import { ToolsSection } from "./sections/ToolsSection";
import { CausesSection } from "./sections/CausesSection";
import { CatalystsSection } from "./sections/CatalystsSection";
import { hiddenSectionsFor } from "./access";
import type { HubDataSource, HubEntity, HubSectionId, HubViewer } from "./types";

// Lazy, like the pencil's own SeedingModal/ManageModal (AdminEditButton.tsx):
// each pulls in the full seeding/manage flow (section registries, AI prompt
// registry, useAccessToken's Supabase client) and should not ride along in
// every Hub open — only an admin who actually picks the Seed/Manage rail tab
// pays for it.
const SeedSection = dynamic(() => import("./sections/SeedSection").then((m) => m.SeedSection), { ssr: false, loading: () => null });
const ManageSection = dynamic(() => import("./sections/ManageSection").then((m) => m.ManageSection), { ssr: false, loading: () => null });

export interface AdminHubModalProps {
  entity: HubEntity;
  source: HubDataSource;
  mode?: "modal" | "inline";
  open: boolean;
  section: HubSectionId;
  onClose: () => void;
  onSectionChange: (s: HubSectionId) => void;
  /** Who opened it: a podcast manager gets a narrower rail (see access.ts). Default admin. */
  viewer?: HubViewer;
}

/**
 * The Admin Hub (spec §3). Shell + rail + the section the URL names. The
 * data source is whatever the caller hands in: the mock in phase 1, the live
 * one in phase 3. Draft state (a card on its way to the Composer) lives here so
 * it survives section switches and dies with the hub.
 */
export function AdminHubModal({ entity, source, mode = "modal", open, section, onClose, onSectionChange, viewer = "admin" }: AdminHubModalProps) {
  if (!open && mode === "modal") return null;
  return (
    // Keyed on the entity: inline mode swaps entities without unmounting, and a
    // draft card, a seeded overrides form or an applied override belongs to the
    // page it was made on. Without the key they bled into the next one.
    <HubDataSourceProvider key={entity.key} source={source} entity={entity} viewer={viewer}>
      <HubDraftProvider>
        <HubFlowGuardProvider>
          <HubBody entity={entity} source={source} mode={mode} open={open} section={section} onClose={onClose} onSectionChange={onSectionChange} viewer={viewer} />
        </HubFlowGuardProvider>
      </HubDraftProvider>
    </HubDataSourceProvider>
  );
}

interface HubBodyProps {
  entity: HubEntity;
  source: HubDataSource;
  mode: "modal" | "inline";
  open: boolean;
  section: HubSectionId;
  onClose: () => void;
  onSectionChange: (s: HubSectionId) => void;
  viewer: HubViewer;
}

function HubBody({ entity, source, mode, open, section: requested, onClose, onSectionChange, viewer }: HubBodyProps) {
  // Each open reads fresh: the hub's read cache goes when the hub does (it is keyed per entity).
  useEffect(() => clearResources, []);
  const hiddenSections = hiddenSectionsFor(entity, viewer);
  // A `?hub=<section>` link can name a section this viewer's rail hides.
  const section: HubSectionId = hiddenSections.includes(requested) ? "overview" : requested;
  const { closeBlocked, closeBlockedMessage, shouldReloadOnClose } = useHubFlowGuard();

  // Seed/Manage stay mounted (hidden, not unmounted) once first visited, so an
  // in-flight generation or save survives switching to another rail tab — the
  // other sections don't need this (nothing of theirs is lost by remounting).
  const [visited, setVisited] = useState<Partial<Record<"seed" | "manage", true>>>(
    section === "seed" || section === "manage" ? { [section]: true } : {},
  );
  // Adjusted during render (React's pattern for state derived from a prop), not in an effect.
  if ((section === "seed" || section === "manage") && !visited[section]) {
    setVisited((prev) => ({ ...prev, [section]: true }));
  }

  const handleClose = () => {
    if (!shouldReloadOnClose) return onClose();
    // Reload WITHOUT `?hub=`: a plain reload keeps it, and the hub reopens on the
    // fresh page. A same-URL `replace` would only be a hash jump, hence reload.
    const url = new URL(window.location.href);
    if (!url.searchParams.has("hub")) return window.location.reload();
    url.searchParams.delete("hub");
    window.location.replace(url.toString());
  };

  // Seed/Manage report their own footer (Generate/Save bar) up here instead of
  // rendering it inline — HubShell puts it OUTSIDE the scrollable main panel so
  // it always spans the panel's full width and sits at its bottom, even when
  // the section's content is shorter than the viewport. Only the ACTIVE
  // section's footer is shown even though both stay mounted once visited.
  const [footers, setFooters] = useState<Partial<Record<"seed" | "manage", React.ReactNode>>>({});
  const onSeedFooterChange = useCallback((f: React.ReactNode | null) => setFooters((p) => ({ ...p, seed: f })), []);
  const onManageFooterChange = useCallback((f: React.ReactNode | null) => setFooters((p) => ({ ...p, manage: f })), []);
  const activeFooter = section === "seed" ? footers.seed : section === "manage" ? footers.manage : undefined;

  return (
    <HubShell
      mode={mode}
      open={open}
      onClose={handleClose}
      entity={entity}
      sourceLabel={source.sourceLabel}
      section={section}
      onSectionChange={onSectionChange}
      hiddenSections={hiddenSections}
      closeBlocked={closeBlocked}
      closeBlockedMessage={closeBlockedMessage}
      footer={activeFooter}
    >
      {section === "overview" && <OverviewSection onGoToSection={onSectionChange} />}
      {section === "causes" && <CausesSection />}
      {section === "catalysts" && <CatalystsSection />}
      {section === "share" && <ShareCardsSection onGoToSection={onSectionChange} />}
      {section === "milestones" && <MilestonesSection />}
      {section === "compose" && <ComposerSection onGoToSection={onSectionChange} />}
      {section === "tools" && <ToolsSection />}
      {visited.seed && <div hidden={section !== "seed"}><SeedSection entity={entity} onFooterChange={onSeedFooterChange} /></div>}
      {visited.manage && <div hidden={section !== "manage"}><ManageSection entity={entity} onFooterChange={onManageFooterChange} /></div>}
    </HubShell>
  );
}
