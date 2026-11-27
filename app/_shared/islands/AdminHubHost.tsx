"use client";

import { useEffect, useRef } from "react";
import { AdminHubMount } from "@/components/admin/hub/AdminHubMount";
import { useAdminHub } from "@/components/admin/hub/useAdminHub";
import type { HubEntity, HubShareActions, HubToolHost, HubViewer } from "@/components/admin/hub/types";
import { LazyToaster } from "@/app/(app)/_components/shell/islands/LazyToaster";
import {
  composeShareCardAction,
  regenerateShareImageAction,
} from "@/app/_shared/share/shareImageActions";
/** The share-image actions: draw only on Generate / Regenerate (fire and forget, the hub polls). */
const SHARE_ACTIONS: HubShareActions = {
  regenerate: regenerateShareImageAction,
  compose: composeShareCardAction,
};

/** App Router pages have no pencil (CLAUDE.md §3 rule 12): an empty host, so Tools lists nothing to open. */
const NO_TOOLS: HubToolHost = { available: [], open: () => false };

/**
 * The admin's hub, mounted as the admin wrote it: `AdminHubMount` keeps its open state in
 * `?hub=` (`useAdminHub`, App Router search params), reads through the hub's own read cache
 * (`components/admin/hub/data/hubResource.ts`, no client data library) and toasts through the shadcn
 * toaster. Only ever loaded by
 * `AdminHub`, on demand.
 *
 * An empty `toolHost`: App Router pages have no pencil (CLAUDE.md §3 rule 12), so the Tools
 * section says where its tools are instead of listing buttons that cannot open
 * (docs/features/admin-hub/tech-debt.md).
 *
 * The share-image Server Actions (`app/_shared/share/shareImageActions.ts`) are handed in here; the
 * hub's own reads and writes import theirs (`components/admin/hub/data/serverActions.ts`).
 */
export function AdminHubHost({ entity, openOnMount, viewer }: { entity: HubEntity; openOnMount: boolean; viewer: HubViewer }) {
  return (
    <>
      <AdminHubMount entity={entity} viewer={viewer} shareActions={SHARE_ACTIONS} toolHost={NO_TOOLS} />
      {openOnMount && <OpenHub />}
      <LazyToaster />
    </>
  );
}

/** The press that loaded the hub opens it, through the hub's own URL write. */
function OpenHub() {
  const { openHub } = useAdminHub();
  const opened = useRef(false);
  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    openHub();
  }, [openHub]);
  return null;
}
