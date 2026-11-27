import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

/**
 * The dashboard's frame (static): the heading, and the list and detail cards with their titles.
 * The skeleton and the loaded dashboard render inside the same frame, so nothing moves when the
 * fan's pledges arrive. `data-pledges-page` is the skeleton fit's root (`_lib/skeletonFit.ts`). The
 * columns are `minmax(0, …)`: a long show or guest name truncates inside its card instead of
 * widening the column past a phone's screen. Signed in, the cards are not laid out until the fit has
 * landed (`--sk-g`, set by the page's `fit` hole whatever it answers): it streams after the static
 * shell, and skeletons resized after they painted would shift the page. The frame is then at least a
 * screen tall, so the footer stays below the fold while they arrive.
 */
export function PledgesFrame({ list, detail }: { list: ReactNode; detail: ReactNode }) {
  return (
    <div data-pledges-page="" className="mx-auto max-w-6xl space-y-6 px-4 py-8 sm:px-6 lg:px-8 [html[data-auth=in]_&]:min-h-screen">
      <div className="space-y-2">
        <h1 className="text-3xl font-semibold tracking-tight text-gray-900 dark:text-white">Pledges</h1>
        <p className="max-w-2xl text-sm text-gray-500 dark:text-gray-400">
          Every pledge you have made, what it is waiting on, and what happens to the money.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)] [html[data-auth=in]_&]:[display:var(--sk-g,none)]">
        <Card className="border border-gray-200/70 bg-white/90 shadow-sm dark:border-white/10 dark:bg-[#0e0b16]">
          <CardHeader>
            <CardTitle className="text-lg font-semibold">Active and recent pledges</CardTitle>
          </CardHeader>
          <CardContent>{list}</CardContent>
        </Card>

        <Card className="border border-gray-200/70 bg-white/90 shadow-sm dark:border-white/10 dark:bg-[#0e0b16]">
          <CardHeader>
            <CardTitle className="text-lg font-semibold">Pledge detail</CardTitle>
          </CardHeader>
          <CardContent>{detail}</CardContent>
        </Card>
      </div>
    </div>
  );
}

export const SIGNED_OUT_LIST = "Sign in to see the pledges you have made.";
export const NO_PLEDGES = "You have not pledged to a nomination yet. Pledges you make will appear here.";
export const NO_SELECTION = "Select a pledge to see what you authorized, where it stands, and its timeline.";

/** The dashed notice both cards use for an empty state. */
export function PledgesNotice({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <div className="rounded-xl border border-dashed border-gray-300 p-6 text-sm text-gray-500 dark:border-white/10 dark:text-gray-400" data-testid={testId}>
      {children}
    </div>
  );
}
