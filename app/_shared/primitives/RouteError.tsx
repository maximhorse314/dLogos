"use client";

import { useEffect } from "react";
import { Button } from "@/components/ui/button";
import { StatusMessage } from "./StatusMessage";

export type RouteErrorProps = { error: Error & { digest?: string }; retry?: () => void; reset?: () => void };

/** Every `error.tsx` body: logs the error and offers a retry (docs/playbooks/page.md §12). */
export function RouteError({
  error,
  retry,
  reset,
  label,
  title = "Something went wrong",
  body = "Our team has been notified. Please try again.",
}: RouteErrorProps & { label: string; title?: string; body?: string }) {
  useEffect(() => {
    console.error(`[${label}] route error boundary`, error);
  }, [error, label]);
  const again = retry ?? reset;
  return (
    <StatusMessage
      title={title}
      body={body}
      action={again ? <Button onClick={() => again()}>Try again</Button> : undefined}
    />
  );
}
