import type { Podcast } from "@/interfaces/podcast";

/** What the page hands its `ActionHost` for the dialogs. */
export interface PodcastHostCtx {
  /** The podcast, without `page_config` (the dialogs read id / name / slug / artwork / host). */
  podcast: Podcast;
  /** From the identity cookie: a signed-out "Suggest a topic" opens the sign-in dialog first. */
  isSignedIn: boolean;
}

export type DialogProps = {
  data: Record<string, string>;
  ctx: PodcastHostCtx;
  onClose: () => void;
  /** Sign-in finished (the auth dialog): the host refreshes and re-runs a pending action. */
  onSignedIn?: () => void;
};
