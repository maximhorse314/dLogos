"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { AdminHubButton } from "@/components/admin/hub/AdminHubButton";
import type { HubEntity, HubViewer } from "@/components/admin/hub/types";
import { useAuthState } from "@/hooks/useAuthState";
import { useViewAsFan } from "@/lib/admin/viewAsFan";
import { hubAccessAction } from "@/app/_shared/admin/hubActions";

/**
 * THE ADMIN HUB ON AN APP ROUTER PAGE. A small client island every page renders
 * for everyone; nothing about it is decided on the server, so no page read and
 * no first-paint HTML depends on who is looking.
 *
 * 1. Signed out, or viewing as a fan (`lib/admin/viewAsFan`; the shell's banner
 *    is the way back): nothing, and no request. Nothing on the server or on the
 *    first client render either: `useAuthState` reads the session after mount.
 * 2. Signed in: one `hubAccessAction` (Server Action, `app/_shared/admin/hubActions.ts`) for this page — "admin" (a
 *    dLogos address), "manager" (a `podcast_managers` row for its podcast) or
 *    null. Only an ok answer naming one of the two shows the button; a session
 *    that is gone or expired (no token, a 401) is no button, and is not
 *    remembered, so the next sign-in asks again. The answer only decides whether
 *    to SHOW the button: every hub route re-checks the grant itself
 *    (`requireHubAccess`), so a forged answer opens a hub whose every call 403s.
 * 3. The hub itself — `AdminHubMount` behind the Pages-router bridge
 *    (`AdminHubHost`) — is downloaded on the first press (`next/dynamic`), then
 *    takes over this spot with the same button. A `?hub=<section>` deep link
 *    loads it as soon as access is known. Either way the dynamic loading
 *    placeholder can only show once access is known; losing access (a sign-out,
 *    fan view) drops the loaded hub, so regaining it shows the button, not a
 *    hub that pops open again.
 */
const noop = () => {};
const noopSubscribe = () => noop;
const hasHubLink = () => new URLSearchParams(window.location.search).has("hub");
const noHubLinkOnServer = () => false;

const AdminHubHost = dynamic(() => import("./AdminHubHost").then((m) => m.AdminHubHost), {
  ssr: false,
  loading: () => <AdminHubButton onClick={noop} />,
});

/** The page the entity names (`kind=&podcast=&profile=`): the access answer's cache key and its ref. */
function accessQuery(entity: HubEntity): string {
  const params = new URLSearchParams({ kind: entity.kind });
  if (entity.kind !== "speaker" && entity.podcast) params.set("podcast", entity.podcast.id);
  if (entity.kind !== "podcast" && entity.speaker) params.set("profile", entity.speaker.id);
  return params.toString();
}

// One answer per (viewer, page) per page load, however many times the island mounts.
const asked = new Map<string, Promise<HubViewer | null>>();

function readAccess(query: string, who: string): Promise<HubViewer | null> {
  const key = `${who}|${query}`;
  let pending = asked.get(key);
  if (!pending) {
    pending = (async () => {
      try {
        // Imported on demand: the token helper carries the Supabase client, which
        // a signed-out reader's island never needs.
        const { getFEAccessToken } = await import("@/utils/auth");
        const token = await getFEAccessToken();
        const params = new URLSearchParams(query);
        const ref = { kind: params.get("kind"), podcastId: params.get("podcast") ?? undefined, profileId: params.get("profile") ?? undefined };
        const json = await hubAccessAction(token, ref);
        if (!json.success) throw new Error("no answer");
        const viewer = json.data?.viewer;
        return viewer === "admin" || viewer === "manager" ? viewer : null;
      } catch {
        // No session or no answer: no button. Nothing here is worth telling a reader.
        asked.delete(key);
        return null;
      }
    })();
    asked.set(key, pending);
  }
  return pending;
}

function useHubAccess(entity: HubEntity | null): HubViewer | null {
  const { userSignedIn, userInfo } = useAuthState();
  const fanView = useViewAsFan();
  const who = userInfo?.email ?? "";
  const query = entity ? accessQuery(entity) : null;
  const key = `${who}|${query}`;
  const [answer, setAnswer] = useState<{ key: string; viewer: HubViewer | null } | null>(null);

  useEffect(() => {
    if (!userSignedIn || !query || fanView) return;
    let live = true;
    void readAccess(query, who).then((viewer) => {
      if (live) setAnswer({ key: `${who}|${query}`, viewer });
    });
    return () => {
      live = false;
    };
  }, [userSignedIn, query, who, fanView]);

  // An answer for another viewer or page (a sign-out, a swap) is not this one's.
  return userSignedIn && !fanView && answer?.key === key ? answer.viewer : null;
}

export function AdminHub({ entity }: { entity: HubEntity | null }) {
  const viewer = useHubAccess(entity);
  const [load, setLoad] = useState<"click" | "link" | null>(null);

  // Access lost (a sign-out, fan view): forget the loaded hub, during render.
  if (!viewer && load) setLoad(null);

  // A `?hub=` deep link loads the hub once access is known (again when it is regained), during render.
  const linked = useSyncExternalStore(noopSubscribe, hasHubLink, noHubLinkOnServer);
  const [accessFor, setAccessFor] = useState<HubViewer | null>(null);
  if (viewer !== accessFor) {
    setAccessFor(viewer);
    if (viewer && linked) setLoad((l) => l ?? "link");
  }

  if (!entity || !viewer) return null;
  if (!load) return <AdminHubButton onClick={() => setLoad("click")} />;
  return <AdminHubHost entity={entity} openOnMount={load === "click"} viewer={viewer} />;
}
