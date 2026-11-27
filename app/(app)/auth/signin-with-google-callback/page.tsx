import type { Metadata } from "next";
import { flowPageMetadata } from "@/app/_shared/lib/flowMetadata";
import { GoogleCallback } from "../_components/GoogleCallback";

/** Google OAuth's return URL (`useGoogle`, the nomination vote form). Client-only work; see `GoogleCallback`. */
export const metadata: Metadata = flowPageMetadata("/auth/signin-with-google-callback");

export default function SignInWithGoogleCallbackPage() {
  return <GoogleCallback />;
}
