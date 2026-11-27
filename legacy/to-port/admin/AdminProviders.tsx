"use client";

import { useState, type ReactNode } from "react";
import { SWRConfig } from "swr";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { DEFAULT_QUERY_OPTIONS } from "@/lib/queryConfig";

/**
 * The Pages `_app` providers /admin's components still read (`legacy/to-port/_app.tsx`): TanStack
 * Query and SWR with the old global fetcher. Mounted by the /admin page only
 * (`app/(app)/admin/page.tsx`), so neither library reaches any other route's bundle. Goes away
 * when /admin is ported (legacy/to-port/README.md).
 */

// One cache for the tab's lifetime, as `_app` kept it: data stays put across re-renders.
const swrCache = new Map<string, unknown>();

function fetcher(resource: string, init?: RequestInit) {
  if (resource.includes("undefined")) return Promise.resolve(null);
  return fetch(resource, init).then((res) => res.json());
}

export function AdminProviders({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: DEFAULT_QUERY_OPTIONS }));
  return (
    <QueryClientProvider client={queryClient}>
      <SWRConfig value={{ fetcher, errorRetryCount: 3, provider: () => swrCache as Map<string, never> }}>
        {children}
      </SWRConfig>
    </QueryClientProvider>
  );
}
