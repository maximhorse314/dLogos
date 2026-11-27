"use client";

import { refreshPage } from "@/app/_shared/lib/viewer/refresh";
import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { ReloadIcon } from "@radix-ui/react-icons";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Button as AtomButton } from "@/components/ui/atoms/button/Button";
import { useAuthState } from "@/hooks/useAuthState";
import { dispatchAuthStateChange } from "@/utils/authEvents";
import { SignInDialog } from "@/app/_shared/auth/SignInDialog";
import { SiteLink } from "@/app/_shared/primitives/SiteLink";
import type { OwnProfile } from "@/services/profiles/writes";

/** The form (react-hook-form, zod, supabase-js) loads only once the session check passes. */
const UserSettingsForm = dynamic(() => import("./UserSettingsForm").then((m) => m.UserSettingsForm), {
  ssr: false,
  loading: () => <Spinner />,
});

/** `AuthProtectedPage`'s back target (its default `redirectPath`). */
const BACK_PATH = "/podcasts";

function Spinner() {
  return (
    <div className="max-w-4xl mx-auto flex items-center justify-center py-16">
      <div className="text-center">
        <ReloadIcon className="h-8 w-8 animate-spin mx-auto mb-4" />
        <p className="text-muted-foreground">Loading...</p>
      </div>
    </div>
  );
}

/**
 * `components/auth/AuthProtectedPage.tsx` around `UserSettingsForm`, for the
 * App Router: the same three states in the same markup — loading, "Authentication
 * Required" (no session in this browser), "Verification Required" (signed in but
 * no Supabase session) — then the form. The Pages sign-in dialogs
 * (`AuthenticationFlow`, `AuthenticationDialog`) are replaced by the App Router's
 * `SignInDialog` (finalization F15); on success the auth state is re-broadcast
 * (`dispatchAuthStateChange`, as the Pages dialogs' `onComplete` did) and the
 * route refreshes so the server re-reads the identity cookie.
 */
export function SettingsGate({ slug, profile }: { slug: string; profile: OwnProfile }) {
  const { userSignedIn, isLoaded } = useAuthState();
  // Bumped by a verification sign-in, so the session is checked again (the
  // Pages gate re-checked only when `userSignedIn` flipped, which a
  // verification of an already signed-in fan never does).
  const [checkEpoch, setCheckEpoch] = useState(0);

  if (!isLoaded) return <Spinner />;
  if (!userSignedIn) return <AuthenticationRequired />;
  return <SessionCheck key={checkEpoch} slug={slug} profile={profile} onVerified={() => setCheckEpoch((n) => n + 1)} />;
}

function useSignedInRefresh() {
  const router = useRouter();
  return () => {
    dispatchAuthStateChange(true);
    refreshPage(router);
  };
}

function BackButton() {
  return (
    <Button asChild variant="outline">
      <SiteLink href={BACK_PATH}>Back</SiteLink>
    </Button>
  );
}

function AuthenticationRequired() {
  const [open, setOpen] = useState(false);
  const onSignedIn = useSignedInRefresh();
  return (
    <div className="max-w-4xl mx-auto">
      <Card className="overflow-hidden">
        <CardHeader className="bg-gradient-to-r from-purple-700 to-purple-900 dark:from-purple-800 dark:to-purple-950 text-white">
          <h1 className="text-3xl font-bold">Authentication Required</h1>
          <p className="mt-2">You need to log in to access this page</p>
        </CardHeader>
        <CardContent className="p-6 text-center">
          <p className="mb-4">Please log in to your account to continue</p>
          <div className="flex justify-center gap-4">
            <BackButton />
            <AtomButton variant="primary" size="sm" onClick={() => setOpen(true)}>
              Sign in
            </AtomButton>
          </div>
        </CardContent>
      </Card>
      {open && (
        <SignInDialog
          title="Authentication Required"
          description="Please authenticate to continue"
          onClose={() => setOpen(false)}
          onSignedIn={() => {
            setOpen(false);
            onSignedIn();
          }}
        />
      )}
    </div>
  );
}

/** Mounted only while signed in, so each sign-in starts a fresh check. */
function SessionCheck({ slug, profile, onVerified }: { slug: string; profile: OwnProfile; onVerified: () => void }) {
  const router = useRouter();
  const [hasSession, setHasSession] = useState<boolean | null>(null);
  const [dialogOpen, setDialogOpen] = useState(true);
  const onSignedIn = useSignedInRefresh();

  useEffect(() => {
    let cancelled = false;
    import("@/services/frontendAuthService")
      .then(({ frontendAuthService }) => frontendAuthService.getSession())
      .then(({ data }) => {
        if (!cancelled) setHasSession(Boolean(data.session));
      })
      .catch((error) => {
        console.error("Error fetching session:", error);
        if (!cancelled) setHasSession(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (hasSession === null) return <Spinner />;

  if (hasSession) {
    return (
      <UserSettingsForm
        initialProfile={profile}
        onSlugChange={(nextSlug) => {
          if (nextSlug === slug) return;
          router.replace(`/profiles/${encodeURIComponent(nextSlug)}/edit`);
        }}
      />
    );
  }

  return (
    <div className="max-w-4xl mx-auto">
      <Card className="overflow-hidden">
        <CardHeader className="bg-gradient-to-r from-yellow-500 to-amber-600 dark:from-yellow-600 dark:to-amber-700 text-white">
          <h1 className="text-3xl font-bold">Verification Required</h1>
          <p className="mt-2">Your account needs to be verified</p>
        </CardHeader>
        <CardContent className="p-6">
          <div className="text-center mb-6">
            <p className="mb-4">You&apos;re signed in, but we need to verify your account to continue.</p>
            <p className="mb-6 text-muted-foreground">
              Please click the button below to send a verification code to your email.
            </p>
          </div>

          <div className="flex justify-center gap-4 mt-6">
            <BackButton />
            <Button onClick={() => refreshPage(router)}>Refresh Page</Button>
          </div>
        </CardContent>
      </Card>
      {/* Open on arrival, as the Pages route's `AuthenticationDialog open={true}`. */}
      {dialogOpen && (
        <SignInDialog
          title="Authentication Required"
          description="Please verify your account to continue."
          onClose={() => setDialogOpen(false)}
          onSignedIn={() => {
            setDialogOpen(false);
            onSignedIn();
            onVerified();
          }}
        />
      )}
    </div>
  );
}
