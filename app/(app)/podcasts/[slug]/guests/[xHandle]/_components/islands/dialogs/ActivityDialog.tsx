"use client";

import { useEffect, useState } from "react";
import { ActivityFeedDialog } from "@/app/_shared/islands/dialogs/ActivityFeedDialog";
import type { GlobalActivity } from "@/lib/activity/types";
import { loadActivityDialogRows } from "../../../_lib/activityActions";
import type { DialogProps } from "../ActionHost";

/**
 * "View all activity" — the shared activity dialog, loaded on first click.
 * The nomination's own boost/pledge rows (not in the global feed) are read by
 * a Server Action when it opens — built server-side exactly like the Pages
 * route's `boostActivities`/`pledgeActivities` — and merge in when they land,
 * alongside the modal's own global-feed fetch.
 */
export default function ActivityDialog({ data, onClose }: DialogProps) {
  const [rows, setRows] = useState<{ boosts: GlobalActivity[]; pledges: GlobalActivity[] }>({ boosts: [], pledges: [] });

  useEffect(() => {
    let live = true;
    loadActivityDialogRows({
      podcastId: data.podcastId,
      nomineeProfileId: data.nomineeProfileId,
      podcastSlug: data.podcastSlug,
      nomineeSlug: data.nomineeSlug,
      podcastName: data.podcastName,
      guestName: data.guestName,
      xHandle: data.xHandle || null,
    }).then(
      (reply) => live && reply.success && setRows(reply.data),
      (error) => console.error("[nomination] activity rows failed", error),
    );
    return () => {
      live = false;
    };
  }, [data.podcastId, data.nomineeProfileId, data.podcastSlug, data.nomineeSlug, data.podcastName, data.guestName, data.xHandle]);

  return (
    <ActivityFeedDialog
      onClose={onClose}
      podcastId={data.podcastId}
      podcastName={data.podcastName}
      guestName={data.guestName}
      boostActivities={rows.boosts}
      pledgeActivities={rows.pledges}
    />
  );
}
