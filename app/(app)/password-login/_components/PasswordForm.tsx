"use client";

import { useState, type FormEvent } from "react";
import { verifySitePassword } from "../_lib/actions";

/**
 * The password form from `pages/password-login.tsx` (same markup, copy and
 * timings): the `verifySitePassword` Server Action sets the `site-access` cookie;
 * on success a one-second "verified" state, then a FULL navigation so the new
 * cookie reaches `proxy.ts` on the next request. `redirectTo` arrives resolved
 * and same-site checked (`_lib/gate.ts`).
 */
export function PasswordForm({ placeholder, redirectTo }: { placeholder: string; redirectTo: string }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [isLoading, setIsLoading] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setIsLoading(true);

    try {
      const result = await verifySitePassword(password);

      if (result.success) {
        setError("");
        setIsSuccess(true);
        setTimeout(() => window.location.replace(redirectTo), 1000);
      } else {
        setError(result.message || "Invalid password");
      }
    } catch (err) {
      console.error("Error verifying password:", err);
      setError("Failed to verify password. Please try again.");
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <form className="mt-8 space-y-6" onSubmit={handleSubmit}>
      {error && <div className="text-red-500 text-sm text-center">{error}</div>}

      {isSuccess && <div className="text-green-500 text-sm text-center">Password verified! Redirecting...</div>}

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
          placeholder={placeholder}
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
  );
}
