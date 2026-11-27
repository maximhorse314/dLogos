// components/admin/hub/AdminHubMount.tsx
//
// The hub as a page mounts it (spec §2.1): one button in the section nav, and the
// hub itself behind `?hub=<section>`.
//
// THREE THINGS THIS OWNS, so the three live pages do not each own them:
//
// 1. THE MODAL IS LAZY. A static import would put the whole hub — gallery, canvas
//    draw, composer — into the page chunk every visitor downloads, and this is
//    admin-only furniture on three of the biggest public pages.
//
// 2. THE SOURCE IS BUILT ONCE PER TOOL HOST. `createLiveHubDataSource` is a plain
//    object of closures, so a fresh one on every render would give TanStack a new
//    queryFn identity each time. Memoised on the host, which is itself stable
//    until the page's own gates move: `closeHub` is stable (`useAdminHub` writes
//    the URL with `history.replaceState`, no router object), so closing over it
//    does not rebuild the source on the very act of opening the hub.
//
// 3. OPENING A TOOL CLOSES THE HUB. The pencil's modals are page-level overlays;
//    left open, the hub would sit on top of the very thing the admin asked for.
//    This no longer applies to Seed/Manage — they're Hub-native rail sections
//    (SeedSection, ManageSection) and never call `host.open`, so picking them
//    keeps the hub open instead of handing off to the pencil.
"use client";
import React, { useCallback, useMemo } from "react";
import dynamic from "next/dynamic";
import { toast } from "sonner";
import { AdminHubButton } from "./AdminHubButton";
import { useAdminHub } from "./useAdminHub";
import { createLiveHubDataSource } from "./data/live";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";
import type { HubEntity, HubShareActions, HubToolHost, HubViewer } from "./types";

const AdminHubModal = dynamic(() => import("./AdminHubModal").then((m) => m.AdminHubModal), {
  ssr: false,
  loading: () => null,
});

interface Props {
  /** Null when the page could not identify itself — then nothing renders (see pageEntity). */
  entity: HubEntity | null;
  /** The page's own pencil, once it has mounted. Absent: the Tools section announces. */
  toolHost?: HubToolHost | null;
  className?: string;
  /** Who the page decided this is (server-side). Default admin. */
  viewer?: HubViewer;
  /** The share-image Server Actions; the App Router mount passes them (see `HubShareActions`). */
  shareActions?: HubShareActions;
}

export function AdminHubMount({ entity, toolHost, className, viewer = "admin", shareActions }: Props) {
  const { open, section, openHub, closeHub, setSection } = useAdminHub();

  const host = useMemo<HubToolHost | undefined>(() => {
    if (!toolHost) return undefined;
    return {
      available: toolHost.available,
      open: (id) => {
        const opened = toolHost.open(id);
        if (opened) closeHub();
        return opened;
      },
    };
  }, [toolHost, closeHub]);

  // The one display gate every pledging affordance reads. It is FALSE during SSR
  // and on the first client render by design (g116), so the gallery gains its
  // money families a beat after hydration on a host where pledging is on, and
  // never on one where it is off.
  const pledgingUi = usePledgingUiEnabled();

  const source = useMemo(
    () => createLiveHubDataSource({ announce: (m) => toast(m), tools: host, pledgingUi, share: shareActions }),
    [host, pledgingUi, shareActions],
  );

  const onOpen = useCallback(() => openHub(), [openHub]);

  if (!entity) return null;
  return (
    <>
      <AdminHubButton onClick={onOpen} className={className} />
      {open && (
        <AdminHubModal
          entity={entity}
          source={source}
          open
          section={section}
          onClose={closeHub}
          onSectionChange={setSection}
          viewer={viewer}
        />
      )}
    </>
  );
}
