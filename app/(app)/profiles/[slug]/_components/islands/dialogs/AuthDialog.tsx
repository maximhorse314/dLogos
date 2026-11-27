"use client";

import { SignInDialog } from "@/app/_shared/auth/SignInDialog";
import type { DialogProps } from "./types";

/**
 * The sign-in dialog an action opens where the original does (the speaker
 * favourite: `KOLProfileView`'s "Log in to vote"). On success the host
 * refreshes the page as the viewer and re-runs the pending action.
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
