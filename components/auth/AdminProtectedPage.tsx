"use client";

import React, { useEffect } from "react";
import { useAuthState } from "@/hooks/useAuthState";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { dispatchAuthStateChange } from "@/utils/authEvents";
import { ReloadIcon } from "@radix-ui/react-icons";
import ClientOnly from "@/components/ClientOnly";
import { isDLogosEmail } from "@/utils/utils";

const AdminProtectedPage = ({
  children,
  showLoading = true
}: {
  children: React.ReactNode;
  showLoading?: boolean;
}) => {
  const { userSignedIn, userInfo, isLoaded } = useAuthState();
  const router = useRouter();

  // Handle redirects for signed-in users without dLogos email
  useEffect(() => {
    if (isLoaded && userSignedIn && userInfo) {
      const userEmail = userInfo.email;
      if (!isDLogosEmail(userEmail)) {
        // Try to go back in history, otherwise go to root
        if (window.history.length > 1) {
          router.back();
        } else {
          router.push("/");
        }
      }
    }
  }, [isLoaded, userSignedIn, userInfo, router]);

  // Show loading state
  if (!isLoaded) {
    if (!showLoading) return null;
    
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="flex items-center space-x-2">
          <ReloadIcon className="h-4 w-4 animate-spin" />
          <span>Loading...</span>
        </div>
      </div>
    );
  }

  // Case 1: User is not signed in - show authentication dialog
  if (!userSignedIn) {
    return (
      <AuthenticationDialog
        open={true}
        onComplete={() => {
          dispatchAuthStateChange(true);
        }}
        title="Admin Authentication Required"
        description="Please authenticate with your dLogos email to access the admin dashboard"
        onOpenChange={(open) => {
          if (!open) {
            // If user closes dialog without authenticating, go back
            if (window.history.length > 1) {
              router.back();
            } else {
              router.push("/");
            }
          }
        }}
        allowEditEmail={true}
      />
    );
  }

  // Case 2: User is signed in but doesn't have dLogos email - show access denied
  const userEmail = userInfo?.email;
  if (!isDLogosEmail(userEmail)) {
    return null;
  }

  // Case 3: User is signed in with dLogos email - show protected content
  return <>{children}</>;
};

export default ClientOnly(AdminProtectedPage);

