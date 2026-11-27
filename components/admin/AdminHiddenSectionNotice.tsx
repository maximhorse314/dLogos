"use client";

import React from "react";

interface AdminHiddenSectionNoticeProps {
  /** What's missing, e.g. "highlights", "similar podcasts", "key catalysts" — used in the copy. */
  label: string;
  className?: string;
}

// Admin-only, section-scoped equivalent of the whole-page "This page is
// hidden from the public" banner (pages/podcasts/[slug]/guests/[xHandle]/index.tsx):
// tells an admin a section is currently invisible to visitors because it has
// no content, rather than leaving them to guess why regular users don't see it.
export function AdminHiddenSectionNotice({ label, className = "" }: AdminHiddenSectionNoticeProps) {
  return (
    <div
      className={`bg-amber-500/15 border border-amber-500/40 rounded-lg px-4 py-2 text-sm text-amber-800 dark:text-amber-300 ${className}`}
    >
      This section is hidden from visitors — it has no {label} yet.
    </div>
  );
}

export default AdminHiddenSectionNotice;
