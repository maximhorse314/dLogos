// components/admin/hub/HubRead.tsx
"use client";
import React, { use } from "react";
import h from "./hub.module.css";
import { HUB_COPY } from "./copy";
import { HubBoundary } from "./HubBoundary";
import type { HubReadable } from "./data/hubResource";

/**
 * A hub section's read, rendered: `<Suspense>` with the section's loading line while the Server
 * Action answers, the data handed to `children` once it has, and a failed read STATED with its
 * reason and a retry (a section that swallowed its error used to sit on the loading line forever,
 * indistinguishable from a slow fetch; the no-silent-failures rule). `hubAction` turns an expired
 * session or a non-admin account into a sentence a person can act on, so the reason is shown, not
 * replaced by one generic line.
 */
/**
 * `quiet` renders the `fallback` (a default) on a failure instead of a notice: for a second reader of
 * a read whose failure another part of the section states (one notice per failed read), or a read
 * whose absence has a safe default.
 */
export function HubRead<T>({ read, children, fallback, quiet }: { read: HubReadable<T>; children: (data: T) => React.ReactNode; fallback?: React.ReactNode; quiet?: boolean }) {
  const pending = fallback === undefined ? <p className={h.sectionHint}>{HUB_COPY.loading}</p> : fallback;
  return (
    <HubBoundary
      fallback={pending}
      onRetry={read.refresh}
      failed={(message, retry) => quiet ? pending : (
        <div className={`${h.notice} ${h.noticeWarn}`}>
          {message.trim() ? message : HUB_COPY.loadFailed}{" "}
          <button type="button" className={h.linkBtn} onClick={retry}>{HUB_COPY.retry}</button>
        </div>
      )}
    >
      <Resolved read={read}>{children}</Resolved>
    </HubBoundary>
  );
}

function Resolved<T>({ read, children }: { read: HubReadable<T>; children: (data: T) => React.ReactNode }) {
  return <>{children(use(read.promise))}</>;
}
