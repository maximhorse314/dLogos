import { cache } from "react";
import { callService } from "@/lib/services/callService";
import { hubRole } from "@/services/admin/actor";
import type { HubViewer } from "@/services/podcasts";

/**
 * Who this viewer is to a podcast's pages, server-side: a dLogos admin, a
 * manager of THIS podcast (`podcast_managers`), or null (and no read when
 * signed out).
 *
 * Deliberately NOT how a page decides to show admin controls — those are client
 * islands that ask `hubAccessAction` after hydration. This is only for
 * the decisions that cannot wait for the client: today, whether a HIDDEN
 * nomination page 404s (its managers must reach it to unhide it). So it runs on
 * hidden pages only, never on the common path.
 *
 * The email is the signed identity cookie's, never the request's. Per request.
 */
export const loadHubViewer = cache(
  async (email: string | null, podcastId: string | null): Promise<HubViewer | null> => (email ? (await callService(hubRole, { actor: { email }, podcastId })).data : null),
);
