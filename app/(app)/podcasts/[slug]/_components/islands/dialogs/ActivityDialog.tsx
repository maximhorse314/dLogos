"use client";

import { ActivityFeedDialog } from "@/app/_shared/islands/dialogs/ActivityFeedDialog";
import type { DialogProps } from "./types";

/** "View all activity" — the shared activity dialog, scoped to the show, as the Pages route mounts its `ActivityModal`. */
export default function ActivityDialog({ ctx, onClose }: DialogProps) {
  return <ActivityFeedDialog onClose={onClose} podcastId={ctx.podcast.id} podcastName={ctx.podcast.name} />;
}
