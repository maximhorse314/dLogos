import { FormEvent, useState } from "react";
import { useRouter } from "next/router";
import Head from "next/head";

export default function PasswordLogin() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const router = useRouter();

  const redirectParam =
    typeof router.query.redirect === "string" ? router.query.redirect : "";
  // Fall back to asPath so the copy/redirect are correct even before the
  // router has hydrated its query on this statically-generated page.
  const isPitchGate =
    redirectParam.startsWith("/pitch") ||
    router.asPath.includes("redirect=%2Fpitch");
  const isVisionGate =
    redirectParam === "/vision" ||
    redirectParam === "/vision.html" ||
    router.asPath.includes("redirect=%2Fvision");
  // A visitor sent here by a shared link, not by the testnet wall.
  const isLinkGate = isPitchGate || isVisionGate;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const response = await fetch("/api/verify-password", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password }),
      });

      const data = await response.json();

      if (data.success) {
        // Show a brief success state, then do a full-page navigation so the
        // newly set cookie is sent on the next request.
        setError("");
        setIsSuccess(true);

        setTimeout(() => {
          const redirectTo =
            redirectParam || (isPitchGate ? "/pitch" : isVisionGate ? "/vision" : "/");
          window.location.replace(redirectTo);
        }, 1000);
      } else {
        setError(data.error || "Invalid password");
      }
    } catch (err) {
      console.error("Error verifying password:", err);
      setError("Failed to verify password. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center">
      <Head>
        <title>
          {isPitchGate
            ? "dLogos Pitch Deck"
            : isVisionGate
              ? "dLogos"
              : "Password Protected | dLogos Testnet"}
        </title>
        {/* Gate page - nothing here for crawlers */}
        <meta name="robots" content="noindex,nofollow" key="robots" />
      </Head>
      <div className="w-full max-w-md p-8 space-y-8 bg-card rounded-lg shadow-lg">
        <div>
          <h2 className="text-center text-3xl font-bold">
            {isLinkGate ? "dLogos" : "dLogos Testnet"}
          </h2>
          <p className="mt-2 text-center text-muted-foreground">
            {isPitchGate
              ? "Enter the password provided to you to access the pitch deck."
              : isVisionGate
                ? "Enter the password provided to you to view this page."
                : "This environment is password protected"}
          </p>
        </div>
        
        <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
          {error && (
            <div className="text-red-500 text-sm text-center">{error}</div>
          )}
          
          {isSuccess && (
            <div className="text-green-500 text-sm text-center">
              Password verified! Redirecting...
            </div>
          )}
          
          <div>
            <label htmlFor="password" className="sr-only">
              Password
            </label>
            <input
              id="password"
              name="password"
              type="password"
              required
              className="appearance-none rounded relative block w-full px-3 py-2 border border-border bg-background text-foreground placeholder-muted-foreground focus:outline-none focus:ring-primary focus:border-primary focus:z-10 sm:text-sm"
              placeholder={isLinkGate ? "Enter provided password" : "Enter password"}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              disabled={isLoading}
            />
          </div>

          <div>
            <button
              type="submit"
              disabled={isLoading || isSuccess}
              className="group relative w-full flex justify-center py-2 px-4 border border-transparent text-sm font-medium rounded-md text-primary-foreground bg-primary hover:bg-primary/90 focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-primary disabled:opacity-50 disabled:cursor-not-allowed"
            >
              {isSuccess ? "Redirecting..." : isLoading ? "Verifying..." : "Enter"}
            </button>
          </div>
        </form>
        
        {!isLinkGate && (
          <div className="text-xs text-muted-foreground text-center">
            <p className="mt-1">
              Environment: {process.env.NODE_ENV || "unknown"}
            </p>
          </div>
        )}
      </div>
    </div>
  );
} 