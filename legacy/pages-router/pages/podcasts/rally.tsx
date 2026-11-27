import { useEffect } from "react";
import { useRouter } from "next/router";

/**
 * Redirects to the unified nominate page with step=rally
 * This page has been consolidated into /podcasts/nominate
 */
export default function RallyPage() {
  const router = useRouter();

  useEffect(() => {
    if (!router.isReady) return;

    // Preserve any existing query params and add step=rally
    const params = new URLSearchParams();

    // Copy over all existing query params
    Object.entries(router.query).forEach(([key, value]) => {
      if (typeof value === "string") {
        params.set(key, value);
      } else if (Array.isArray(value)) {
        value.forEach(v => params.append(key, v));
      }
    });

    // Set the step to rally
    params.set("step", "rally");

    router.replace(`/podcasts/nominate?${params.toString()}`);
  }, [router.isReady, router.query, router]);

  // Show nothing while redirecting
  return null;
}
