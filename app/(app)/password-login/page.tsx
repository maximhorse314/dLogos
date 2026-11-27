import { Suspense } from "react";
import type { Metadata } from "next";
import { flowPageMetadata } from "@/app/_shared/lib/flowMetadata";
import { PasswordForm } from "./_components/PasswordForm";
import { resolvePasswordGate } from "./_lib/gate";

/**
 * /password-login — the password gate `proxy.ts` redirects to: the site-wide
 * testnet wall (no `redirect`), and the `/pitch*` and `/vision*` link gates
 * (`?redirect=<path>`). App Router twin of `pages/password-login.tsx`, inside
 * the site chrome as the Pages route is (it renders in `AppLayout`).
 *
 * The gate is decided on the server from the query, so the copy and `<title>`
 * are right when the card streams (the Pages page was static and corrected them
 * after hydration). The frame is synchronous; the card reads `?redirect=` inside
 * a `<Suspense>` with a skeleton of its size. Only the form is a client island.
 */


type SearchParams = Promise<Record<string, string | string[] | undefined>>;

export async function generateMetadata({ searchParams }: { searchParams: SearchParams }): Promise<Metadata> {
  const gate = resolvePasswordGate((await searchParams).redirect);
  return flowPageMetadata("/password-login", gate.title);
}

export default function PasswordLoginPage({ searchParams }: { searchParams: SearchParams }) {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center">
      <div className="w-full max-w-md p-8 space-y-8 bg-card rounded-lg shadow-lg">
        <Suspense fallback={<GateSkeleton />}>
          <GateCard searchParams={searchParams} />
        </Suspense>
      </div>
    </div>
  );
}

async function GateCard({ searchParams }: { searchParams: SearchParams }) {
  const gate = resolvePasswordGate((await searchParams).redirect);
  return (
    <>
      <div>
        <h2 className="text-center text-3xl font-bold">{gate.heading}</h2>
        <p className="mt-2 text-center text-muted-foreground">{gate.copy}</p>
      </div>

      <PasswordForm placeholder={gate.placeholder} redirectTo={gate.redirectTo} />

      {!gate.isLinkGate && (
        <div className="text-xs text-muted-foreground text-center">
          <p className="mt-1">Environment: {process.env.NODE_ENV || "unknown"}</p>
        </div>
      )}
    </>
  );
}

/** The card's heading, copy, field and button while the query is read. */
function GateSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading">
      <div className="mx-auto h-9 w-2/3 rounded-md bg-muted" />
      <div className="mx-auto mt-3 h-5 w-5/6 rounded-md bg-muted" />
      <div className="mt-8 h-[38px] w-full rounded bg-muted" />
      <div className="mt-6 h-[36px] w-full rounded-md bg-muted" />
    </div>
  );
}
