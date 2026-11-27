"use client";

import { SignInDialog } from "@/app/_shared/auth/SignInDialog";
import type { DialogProps } from "./types";

/**
 * The sign-in dialog an action or dialog opens where the original does
 * (favourite, suggest a topic, topic upvote, episode save). On success the host
 * refreshes the page as the viewer and re-runs the pending action when the
 * original does (the favourite).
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
