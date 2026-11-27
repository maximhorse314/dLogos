import { cache, Suspense, type ReactNode } from "react";
import { readSessionViewer, type SessionViewer } from "./session";
import type { ViewerHole } from "./holes";
import { SignedOutDefault } from "./SignedOutDefault";

/**
 * A DETAIL PAGE'S VIEWER HOLES, read on the server (CLAUDE.md §3 rule 5, docs/playbooks/page.md §6a).
 *
 * Detail pages are not prefetched, so the viewer's own state streams in the page's own response:
 * each `ViewerSlot` is a `<Suspense>` whose fallback (the same for everyone) is in the saved HTML,
 * and whose hole reads the session (one read per request) and renders the visitor's version, the
 * signed-out default or the signed-in viewer's. A signed-in visitor never sees the signed-out
 * version first, and there is no second round trip.
 *
 * This module is the only render code that reads the session, and only inside the boundary it
 * renders; only detail routes may render it (`noServerSession.test.ts`).
 */

/** What a page renders for one hole and a signed-in viewer; null keeps the slot's default. */
export type PageHoleRenderer = (hole: ViewerHole, viewer: SessionViewer) => ReactNode | Promise<ReactNode>;

/** The page's renderer for this request (React's per-request cache, set by `ViewerHoles`). */
const scope = cache((): { render: PageHoleRenderer | null } => ({ render: null }));

/**
 * Names the page's hole renderer for every `ViewerSlot` below it: the page (or a Server Action
 * that renders the page's sections) wraps its tree in one. A parent renders before its children,
 * so the slots see it.
 */
export function ViewerHoles({ render, children }: { render: PageHoleRenderer; children: ReactNode }) {
  scope().render = render;
  return <>{children}</>;
}

/**
 * One viewer-dependent spot. `children` is the signed-out default. `pending` is the fallback, the
 * same for every visitor, until the hole answers:
 *
 * - `hidden` (default): the default keeps its box but is invisible (a star, a Vote button);
 * - `none`: nothing (a first-visit modal, the click host, anything out of the flow);
 * - `default`: the default itself, only where the viewer's version looks the same (a share
 *   link's `?ref=`, an input the server re-checks);
 * - a node: that skeleton (a card whose viewer version differs).
 */
export function ViewerSlot({
  id,
  args,
  pending = "hidden",
  as: Box = "div",
  children,
}: {
  id: string;
  args?: ViewerHole["args"];
  pending?: "default" | "hidden" | "none" | ReactNode;
  /** `span` inside phrasing content (a `<p>`). */
  as?: "div" | "span";
  children: ReactNode;
}) {
  const fallback =
    pending === "default" ? (
      children
    ) : pending === "none" ? null : pending === "hidden" ? (
      <Box aria-hidden="true" className="contents invisible" data-viewer-hole={id}>
        {children}
      </Box>
    ) : (
      pending
    );
  return (
    <Suspense fallback={fallback}>
      <Hole hole={{ id, args }} inFallback={pending === "hidden" || pending === "default"}>
        {children}
      </Hole>
    </Suspense>
  );
}

async function Hole({ hole, inFallback, children }: { hole: ViewerHole; inFallback: boolean; children: ReactNode }) {
  const viewer = await readSessionViewer();
  const render = scope().render;
  // The fallback already carries the default: hand it over as a client prop, so the payload refers
  // to it instead of sending it again (`SignedOutDefault`).
  const signedOut = inFallback ? <SignedOutDefault>{children}</SignedOutDefault> : <>{children}</>;
  if (!viewer.identity) return signedOut;
  if (!render) {
    console.error("[viewer] a ViewerSlot outside ViewerHoles", hole.id);
    return signedOut;
  }
  const node = await render(hole, viewer);
  return node ?? signedOut;
}
