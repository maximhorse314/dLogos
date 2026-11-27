"use client";

import type { ReactNode } from "react";

/**
 * A viewer hole's signed-out default, when the slot's fallback already holds the same default
 * (`pending` "hidden" or "default", `slots.tsx`). It renders its children and nothing else; it
 * exists because React's RSC encoder sends an element it has already sent once more as a reference
 * only when it meets it as a client component's prop, never as a server component's return value.
 * So the default (a section body, a row of controls) crosses the wire once per payload, not twice.
 */
export function SignedOutDefault({ children }: { children: ReactNode }) {
  return children;
}
