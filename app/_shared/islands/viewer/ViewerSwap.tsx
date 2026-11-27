"use client";

import { startTransition, useEffect, useState, useSyncExternalStore, type ReactNode } from "react";
import { VIEWER_REFRESH_EVENT } from "@/app/_shared/lib/viewer/refresh";
import { useViewer } from "./ViewerProvider";

/**
 * A region of a static page whose signed-in version differs (a nominate step's comment box, its
 * Favorites tab): `children` is the signed-out render, in the static HTML. Once the shell knows
 * the viewer is signed in (`ViewerProvider`, hint-gated), `load` (a bound Server Action that
 * reads the session and authorizes on its own) returns the viewer's copy, which replaces it;
 * `null` keeps the default. While the hint says signed in and the answer is pending, `pending`
 * (the region's skeleton) shows instead, before hydration too, so a signed-in visitor never sees
 * the signed-out version first. Without `pending` the default keeps its box, invisible.
 *
 * It hydrates as the server rendered it (`pending`, the static HTML's state) and only then follows
 * the shell: a swap inside a boundary that streams in after the shell already knows the viewer
 * would otherwise hydrate against the wrong markup (React #418, then a client render).
 */
const noop = () => () => {};
export function ViewerSwap({ load, pending, children }: { load: () => Promise<ReactNode>; pending?: ReactNode; children: ReactNode }) {
  const viewer = useViewer();
  const hydrated = useSyncExternalStore(noop, () => true, () => false);
  const status = hydrated ? viewer.status : "pending";
  const [answer, setAnswer] = useState<{ for: unknown; node: ReactNode } | null>(null);
  const [round, setRound] = useState(0);

  useEffect(() => {
    const onRefresh = () => setRound((n) => n + 1);
    window.addEventListener(VIEWER_REFRESH_EVENT, onRefresh);
    return () => window.removeEventListener(VIEWER_REFRESH_EVENT, onRefresh);
  }, []);

  useEffect(() => {
    if (status !== "in") return;
    let cancelled = false;
    load().then(
      (node) => {
        if (!cancelled) startTransition(() => setAnswer({ for: load, node }));
      },
      (error) => {
        console.error("[viewer] swap failed", error);
        if (!cancelled) setAnswer({ for: load, node: null });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [status, load, round]);

  const mine = answer?.for === load ? answer : null;
  if (status === "in" && mine?.node) return <div key="viewer" className="contents">{mine.node}</div>;
  const waiting = status === "pending" || (status === "in" && !mine);
  if (!waiting) return <div key="default" className="contents">{children}</div>;
  if (!pending) return <div key="default" className="contents [html[data-auth=in]_&]:invisible">{children}</div>;
  return (
    <>
      <div key="default" className="contents [html[data-auth=in]_&]:hidden">
        {children}
      </div>
      <div key="pending" className="hidden [html[data-auth=in]_&]:contents">
        {pending}
      </div>
    </>
  );
}
