import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/router";
import Head from "next/head";
import Link from "next/link";
import Image from "next/image";
import { ArrowLeft, Mail, CheckCircle, Loader2 } from "lucide-react";
import { useAuthState } from "@/hooks/useAuthState";
import { useOtpVerification } from "@/hooks/useOtpVerification";
import { Button } from "@/components/ui/button";
import { OtpInput } from "@/components/ui/otp-input";
import { Text } from "@/components/ui/atoms/typography/Text";

export default function VerifyEmailPage() {
  const router = useRouter();
  const { email: queryEmail, redirect } = router.query;
  const { userInfo, isLoaded } = useAuthState();

  const [email, setEmail] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [verified, setVerified] = useState(false);

  // Get email from query param or localStorage
  useEffect(() => {
    if (queryEmail && typeof queryEmail === "string") {
      setEmail(queryEmail);
    } else if (isLoaded && userInfo?.email) {
      setEmail(userInfo.email);
    }
  }, [queryEmail, isLoaded, userInfo]);

  const handleSuccess = useCallback((result?: any) => {
    setVerified(true);
    // Redirect after a short delay to show success message
    setTimeout(() => {
      const redirectUrl = redirect && typeof redirect === "string"
        ? redirect
        : "/";
      router.push(redirectUrl);
    }, 1500);
  }, [redirect, router]);

  const {
    isLoading,
    error,
    showOtpInput,
    requestOtp,
    verifyOtp,
    resetOtpState,
    setError
  } = useOtpVerification({
    email,
    onSuccess: handleSuccess,
  });

  // Auto-send OTP when email is available and page loads
  useEffect(() => {
    if (email && !otpSent && !showOtpInput && !verified) {
      setOtpSent(true);
      requestOtp();
    }
  }, [email, otpSent, showOtpInput, verified, requestOtp]);

  const handleResendCode = () => {
    resetOtpState();
    setOtpSent(false);
  };

  // If user is already fully verified (has supabase_user_id), redirect
  useEffect(() => {
    if (isLoaded && userInfo?.supabase_user_id) {
      const redirectUrl = redirect && typeof redirect === "string"
        ? redirect
        : "/";
      router.replace(redirectUrl);
    }
  }, [isLoaded, userInfo, redirect, router]);

  if (!isLoaded) {
    return (
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <>
      <Head>
        <title>Verify Email | dLogos</title>
        <meta name="description" content="Verify your email to unlock all features on dLogos" />
      </Head>

      <div className="min-h-screen bg-background flex flex-col">
        {/* Header */}
        <header className="p-4 border-b border-border">
          <div className="max-w-md mx-auto flex items-center">
            <Link href="/" className="flex items-center gap-2 text-muted-foreground hover:text-foreground transition-colors">
              <ArrowLeft className="w-4 h-4" />
              <span className="text-sm">Back to home</span>
            </Link>
          </div>
        </header>

        {/* Main content */}
        <main className="flex-1 flex items-center justify-center p-4">
          <div className="w-full max-w-md">
            {/* Logo */}
            <div className="flex justify-center mb-8">
              <Image
                src="/dLogos_full_text_white.svg"
                alt="dLogos"
                width={120}
                height={40}
                className="h-10 w-auto dark:block hidden"
              />
              <Image
                src="/dLogos_full_text_black.svg"
                alt="dLogos"
                width={120}
                height={40}
                className="h-10 w-auto dark:hidden block"
              />
            </div>

            {/* Card */}
            <div className="bg-card border border-border rounded-2xl p-8 shadow-sm">
              {verified ? (
                // Success state
                <div className="text-center">
                  <div className="w-16 h-16 bg-green-100 dark:bg-green-900/30 rounded-full flex items-center justify-center mx-auto mb-4">
                    <CheckCircle className="w-8 h-8 text-green-600 dark:text-green-400" />
                  </div>
                  <Text variant="h5" className="mb-2">
                    Email Verified!
                  </Text>
                  <Text variant="bodyM" className="text-muted-foreground mb-4">
                    Your account is now fully set up. Redirecting...
                  </Text>
                  <Loader2 className="w-5 h-5 animate-spin mx-auto text-muted-foreground" />
                </div>
              ) : !email ? (
                // No email state
                <div className="text-center">
                  <div className="w-16 h-16 bg-muted rounded-full flex items-center justify-center mx-auto mb-4">
                    <Mail className="w-8 h-8 text-muted-foreground" />
                  </div>
                  <Text variant="h5" className="mb-2">
                    Verify Your Email
                  </Text>
                  <Text variant="bodyM" className="text-muted-foreground mb-6">
                    No email address found. Please sign in first.
                  </Text>
                  <Button asChild className="w-full">
                    <Link href="/">Go to Home</Link>
                  </Button>
                </div>
              ) : (
                // OTP verification state
                <>
                  <div className="text-center mb-6">
                    <div className="w-16 h-16 bg-primary/10 rounded-full flex items-center justify-center mx-auto mb-4">
                      <Mail className="w-8 h-8 text-primary" />
                    </div>
                    <Text variant="h5" className="mb-2">
                      Check your email
                    </Text>
                    <Text variant="bodyM" className="text-muted-foreground">
                      We sent a verification code to
                    </Text>
                    <Text variant="bodyM" className="font-medium text-foreground">
                      {email}
                    </Text>
                  </div>

                  {error && (
                    <div className="bg-destructive/10 text-destructive text-sm p-3 rounded-md mb-4">
                      {error}
                    </div>
                  )}

                  {showOtpInput ? (
                    <div className="space-y-6">
                      <div>
                        <Text variant="bodyS" className="text-muted-foreground mb-3 text-center">
                          Enter the 6-digit code:
                        </Text>
                        <OtpInput
                          length={6}
                          onComplete={verifyOtp}
                          disabled={isLoading}
                        />
                      </div>

                      {isLoading && (
                        <div className="flex items-center justify-center gap-2 text-muted-foreground">
                          <Loader2 className="w-4 h-4 animate-spin" />
                          <span className="text-sm">Verifying...</span>
                        </div>
                      )}

                      <div className="text-center">
                        <button
                          onClick={handleResendCode}
                          disabled={isLoading}
                          className="text-sm text-primary hover:underline disabled:opacity-50"
                        >
                          Didn&apos;t receive the code? Send again
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-center justify-center gap-2 text-muted-foreground">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span className="text-sm">Sending verification code...</span>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Help text */}
            <div className="text-center mt-6">
              <Text variant="bodyS" className="text-muted-foreground">
                Having trouble?{" "}
                <a href="mailto:team@dlogos.xyz" className="text-primary hover:underline">
                  Contact support
                </a>
              </Text>
            </div>
          </div>
        </main>
      </div>
    </>
  );
}
