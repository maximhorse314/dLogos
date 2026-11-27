/** What the page hands its `ActionHost` for the dialogs. */
export interface ProfileHostCtx {
  /** The profile's share card fields (`UniversalShare`'s `shareSpeaker` / `shareFan`). */
  share: { name: string; xHandle?: string; slug?: string; imageUrl?: string; canonicalUrl: string };
  /** The profile's id. */
  profileId: string;
  /** From the page's viewer hole: the owner's Add dialogs need a signed-in visitor. */
  isSignedIn?: boolean;
  /** From the page's viewer hole: the viewer IS this profile. */
  isOwner?: boolean;
  /** The page-view capture, fired for a signed-in viewer only (`ProfileLayout`'s rule), with `is_own_profile`. */
  detailsView: { event: string; props: Record<string, unknown> };
}

export type DialogProps = {
  data: Record<string, string>;
  ctx: ProfileHostCtx;
  onClose: () => void;
  /** Sign-in finished (the auth dialog): the host refreshes and re-runs a pending action. */
  onSignedIn?: () => void;
};
