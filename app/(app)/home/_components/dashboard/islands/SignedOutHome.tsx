"use client";

import { useEffect } from "react";
import { authHintCookie } from "@/utils/authHint";

/**
 * The dashboard's signed-out answer: its viewer hole found no session (a stale signed-in hint, an
 * expired identity), so the hint is cleared and the visitor goes to the landing, which then does not
 * send them back (`HOME_REDIRECT_SCRIPT`). Renders nothing; the board's skeleton stays until the
 * landing loads.
 */
export function SignedOutHome() {
  useEffect(() => leaveForLanding(document, window.location), []);
  return null;
}

/** Clears the layout hint and replaces the page with the landing. */
export function leaveForLanding(doc: Pick<Document, "cookie">, location: Pick<Location, "replace">): void {
  doc.cookie = authHintCookie(false);
  location.replace("/");
}
