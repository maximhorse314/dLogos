"use client";

import React, { useEffect, useState } from "react";
import { useAuthState } from "@/hooks/useAuthState";
import { useRouter } from "next/navigation";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import Link from "next/link";
import { AuthenticationFlow } from "@/components/auth/AuthenticationFlow";
import { AuthenticationDialog } from "@/components/auth/AuthenticationDialog";
import { dispatchAuthStateChange } from "@/utils/authEvents";
import { ReloadIcon } from "@radix-ui/react-icons";
import ClientOnly from "@/components/ClientOnly";
import { frontendAuthService } from "@/services/frontendAuthService";

const AuthProtectedPage = ({
  children,
  redirectPath = "/podcasts",
  showLoading = true
}: {
  children: React.ReactNode;
  redirectPath?: string;
  showLoading?: boolean;
}) => {
  const { userSignedIn, isLoaded } = useAuthState();
  const [supabaseUser, setSupabaseUser] = useState<any>(null);
  const [isCheckingUser, setIsCheckingUser] = useState(true);
  const router = useRouter();

  useEffect(() => {
    const checkUser = async () => {
      try {
        setIsCheckingUser(true);
        const { data } = await frontendAuthService.getSession();
        
        if (data.session) {
          setSupabaseUser(data.session.user);
        } else {
          setSupabaseUser(null);
        }
      } catch (error) {
        console.error("Error fetching session:", error);
        setSupabaseUser(null);
      } finally {
        setIsCheckingUser(false);
      }
    };

    if (userSignedIn) {
      checkUser();
    } else {
      setIsCheckingUser(false);
    }
  }, [userSignedIn]);

  // Show loading state while authentication is being determined
  if ((!isLoaded || isCheckingUser) && showLoading) {
    return (
      <div className="max-w-4xl mx-auto flex items-center justify-center py-16">
        <div className="text-center">
          <ReloadIcon className="h-8 w-8 animate-spin mx-auto mb-4" />
          <p className="text-muted-foreground">Loading...</p>
        </div>
      </div>
    );
  }

  // If user is not signed in, show authentication UI
  if (!userSignedIn) {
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
              <Button asChild variant="outline">
                <Link href={redirectPath}>Back</Link>
              </Button>
              <AuthenticationFlow 
                onComplete={() => {
                  dispatchAuthStateChange(true);
                }}
                dialogTitle="Authentication Required"
                dialogDescription="Please authenticate to continue"
              />
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }
  
  // If user is signed in but needs deep login verification
  if (!supabaseUser) {
    return (
      <div className="max-w-4xl mx-auto">
        <Card className="overflow-hidden">
          <CardHeader className="bg-gradient-to-r from-yellow-500 to-amber-600 dark:from-yellow-600 dark:to-amber-700 text-white">
            <h1 className="text-3xl font-bold">Verification Required</h1>
            <p className="mt-2">Your account needs to be verified</p>
          </CardHeader>
          <CardContent className="p-6">
            <div className="text-center mb-6">
              <p className="mb-4">
                You&apos;re signed in, but we need to verify your account to continue.
              </p>
              <p className="mb-6 text-muted-foreground">
                Please click the button below to send a verification code to your email.
              </p>
              
              <AuthenticationDialog
                open={true}
                onComplete={() => {
                  dispatchAuthStateChange(true);
                }}
                title="Authentication Required"
                description="Please verify your account to continue."
              />
            </div>
            
            <div className="flex justify-center gap-4 mt-6">
              <Button asChild variant="outline">
                <Link href={redirectPath}>Back</Link>
              </Button>
              <Button onClick={() => router.refresh()}>
                Refresh Page
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }
  
  return <>{children}</>;
};

export default ClientOnly(AuthProtectedPage);
