"use client";

import { Eye } from "lucide-react";
import { useIsAdmin } from "@/hooks/useIsAdmin";
import { setViewAsFan, VIEW_AS_FAN_COPY } from "@/lib/admin/viewAsFan";

/**
 * The way out of "View as a fan". Shown only to a real admin who has the mode
 * on, at the top of the app's content area; a fan never sees it.
 */
export function ViewAsFanBanner() {
  const { isAdmin, isRealAdmin } = useIsAdmin();
  if (!isRealAdmin || isAdmin) return null;
  return (
    <div
      role="region"
      aria-label="Fan view"
      data-view-as-fan-banner
      className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 border-b border-gray-200 bg-[#251633] px-4 py-2 font-author text-sm text-white dark:border-[#251d3a] dark:bg-[#1a1428]"
    >
      <Eye className="h-4 w-4 flex-shrink-0 text-dld-gold2" aria-hidden />
      <span>{VIEW_AS_FAN_COPY.banner}</span>
      <button
        type="button"
        onClick={() => setViewAsFan(false)}
        className="min-h-[32px] rounded-full bg-white px-3.5 text-[13px] font-medium text-[#251633] transition-colors hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        {VIEW_AS_FAN_COPY.exit}
      </button>
    </div>
  );
}
