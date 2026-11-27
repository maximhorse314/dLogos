"use client";

import { useEffect } from "react";
import { rememberAttribution } from "@/lib/attribution";

/**
 * Records where the fan came from (`?ref=`, `utm_*`, an outside referrer) once per full
 * page load, mounted by the root layout. That load is the landing: by the time the fan
 * votes or pledges on /nominate, the URL no longer carries any of it. The rules live in
 * lib/attribution.ts.
 */
export function AttributionCapture() {
  useEffect(() => {
    rememberAttribution();
  }, []);
  return null;
}
