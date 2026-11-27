import type { Metadata } from "next";
import { flowPageMetadata } from "@/app/_shared/lib/flowMetadata";
import { XCallback } from "../_components/XCallback";

/** X OAuth's return URL for a sign-in (sign-in sheet, nomination vote form). Client-only work; see `XCallback`. */
export const metadata: Metadata = flowPageMetadata("/auth/signin-with-x-callback");

export default function SignInWithXCallbackPage() {
  return <XCallback />;
}
