"use client";

import { SignInDialog } from "@/app/_shared/auth/SignInDialog";
import type { DialogProps } from "../ActionHost";

/**
 * The sign-in dialog a gated form opens in its place (Submit Highlight). On
 * success the host refreshes the page as the viewer and the form renders.
 */
export default function AuthDialog({ data, onClose, onSignedIn }: DialogProps) {
  return <SignInDialog title={data.title} description={data.description} onClose={onClose} onSignedIn={onSignedIn ?? onClose} />;
}
