"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { Button } from "@/components/ui/atoms/button/Button";

const SignInDialog = dynamic(() => import("@/app/_shared/auth/SignInDialog").then((m) => m.SignInDialog));

/**
 * The responses page's sign-in for a signed-out visitor: the shared dialog, loaded on the tap. A
 * sign-in renders the page again (`refreshPage`), so its viewer hole reads the responses for the new session.
 */
export function ResponsesSignIn({ showName }: { showName: string }) {
  const [open, setOpen] = useState(false);
  const router = useRouter();
  return (
    <>
      <Button type="button" className="mt-4" onClick={() => setOpen(true)}>
        Sign in
      </Button>
      {open && (
        <SignInDialog
          title={`Sign in to see ${showName}'s responses`}
          description="Use the email the dLogos team added for your show."
          onClose={() => setOpen(false)}
          onSignedIn={() => {
            setOpen(false);
            refreshPage(router);
          }}
        />
      )}
    </>
  );
}
