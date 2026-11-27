import type { ShareContext } from "@/app/_shared/share/shareContext";

/** What the page hands its `ActionHost` for the dialogs. */
export interface EpisodeHostCtx {
  /** The nav share's context (as the Pages route opens `V3ShareModal`) and the episode's canonical URL. */
  share: { context: ShareContext; previewImageUrl: string | null; podcastSlug: string; canonicalUrl: string };
}

export type DialogProps = {
  data: Record<string, string>;
  ctx: EpisodeHostCtx;
  onClose: () => void;
  /** Sign-in finished (the auth dialog): the host refreshes the page as the viewer. */
  onSignedIn?: () => void;
};
