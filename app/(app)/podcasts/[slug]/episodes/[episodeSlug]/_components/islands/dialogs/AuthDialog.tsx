"use client";

import { SignInDialog } from "@/app/_shared/auth/SignInDialog";
import type { DialogProps } from "./types";

/**
 * The sign-in dialog every signed-out control on the page opens (save, like,
 * report, post, rate, ask), with that control's own words. On success the host
 * refreshes the page as the viewer.
 */
export default function AuthDialog({ data, onClose, onSignedIn }: DialogProps) {
  return (
    <SignInDialog
      title={data.title}
      description={data.description}
      onClose={onClose}
      onSignedIn={onSignedIn ?? onClose}
    />
  );
}
