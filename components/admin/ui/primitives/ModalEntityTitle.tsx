'use client';
// components/admin/ui/primitives/ModalEntityTitle.tsx
//
// Canonical header title for the admin full-screen modals. Renders the entity
// being acted on in the "Nominee × Podcast" layout, identically on both the Seed
// and Manage modals (the mode is already stated by the step heading below the
// header, so the title carries no "Seed/Manage" verb). Falls back to just the
// podcast name when there is no nominee (podcast surface). One component → both
// modals can never drift.

import React from 'react';

export function ModalEntityTitle({
  prefix,
  nomineeName,
  podcastName,
}: {
  /** Optional action verb before the entity. Omitted now that the step heading
   *  states the mode; kept in the API for callers that still want one. */
  prefix?: string;
  /** Present for nomination surfaces; absent for podcast surfaces. */
  nomineeName?: string | null;
  podcastName?: string | null;
}) {
  return (
    <span className="truncate">
      {prefix ? <span className="font-semibold">{prefix} </span> : null}
      {nomineeName ? (
        <>
          <span className="font-semibold">{nomineeName}</span>
          <span className="mx-2 text-muted-foreground/60 font-normal">×</span>
          <span className="text-muted-foreground font-normal">{podcastName}</span>
        </>
      ) : (
        <span className="font-semibold">{podcastName}</span>
      )}
    </span>
  );
}
