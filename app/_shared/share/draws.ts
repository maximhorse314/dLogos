/**
 * Handing share-image draws to the draw route, fire and forget: the side-effect half of
 * `services/shareCards` (which only says what is due). Pages, actions and effects call these; the
 * draw route (`/api/v2/share-images/draw`) is the ONE server function that carries @napi-rs/canvas
 * and the fonts, so none of them ships the native addon. Authenticated by a key derived from the
 * service-role secret: no new env var, never public. Design: docs/features/share-cards/architecture.md.
 */
import { createHmac, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
// Next's own request/prerender store: the one way to tell a prerender's render from a request's.
import { inPrerender } from "@/app/_shared/lib/renderKind";
import { logEvent } from "@/lib/errors";
import { callService } from "@/lib/services/callService";
import { isDemoMode } from "@/mocks/demo/flags";
import type { ShareImageRequest } from "@/lib/share-templates/registry";
import {
  drawJobKey,
  dueDraws,
  requestShareImages,
  storedShareImageRequestsByIds,
  voteShareImageRequests,
  type DrawJob,
  type ResolvedShareImage,
} from "@/services/shareCards";

export const DRAW_ROUTE = "/api/v2/share-images/draw";
export const DRAW_KEY_HEADER = "x-share-draw-key";

/** The key the route accepts; null when the server has no secret to derive it from. */
export function drawKey(): string | null {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return secret ? createHmac("sha256", secret).update("share-images-draw").digest("hex") : null;
}

export function isDrawKey(value: string | null | undefined): boolean {
  const key = drawKey();
  if (!key || !value || value.length !== key.length) return false;
  return timingSafeEqual(Buffer.from(value), Buffer.from(key));
}

/**
 * This deployment's own origin: the production domain, a preview's own URL (with Vercel's
 * protection bypass when the project sets one), or the local server.
 */
export function drawOrigin(): string {
  if (process.env.VERCEL_ENV === "production" && process.env.VERCEL_PROJECT_PRODUCTION_URL) return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`;
  const preview = process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL;
  if (preview) return `https://${preview}`;
  return `http://localhost:${process.env.PORT || 3000}`;
}

async function post(jobs: DrawJob[]): Promise<void> {
  const key = drawKey();
  if (!key) throw new Error("no service-role secret to sign the draw request with");
  const headers: Record<string, string> = { "content-type": "application/json", [DRAW_KEY_HEADER]: key };
  if (process.env.VERCEL_AUTOMATION_BYPASS_SECRET) headers["x-vercel-protection-bypass"] = process.env.VERCEL_AUTOMATION_BYPASS_SECRET;
  const res = await fetch(`${drawOrigin()}${DRAW_ROUTE}`, { method: "POST", headers, body: JSON.stringify({ jobs }), cache: "no-store" });
  if (!res.ok) throw new Error(`draw route answered ${res.status}`);
}

/** How long a draw this instance asked for counts as in flight: the draw route's `maxDuration`. */
export const DRAW_IN_FLIGHT_MS = 60_000;
/** Draws this instance asked for (not forced), by key, with when: a burst of renders asks once. */
const inFlight = new Map<string, number>();

/** The jobs not already in flight from this instance, now marked. A forced draw always goes. */
function claim(jobs: DrawJob[], now: number): { fresh: DrawJob[]; keys: string[] } {
  inFlight.forEach((at, key) => {
    if (now - at >= DRAW_IN_FLIGHT_MS) inFlight.delete(key);
  });
  const keys: string[] = [];
  const fresh = jobs.filter((job) => {
    if (job.force) return true;
    const key = drawJobKey(job);
    if (inFlight.has(key)) return false;
    inFlight.set(key, now);
    keys.push(key);
    return true;
  });
  return { fresh, keys };
}

/**
 * Ask the draw route for these jobs. Never rejects (a failure is logged and frees its keys); a no-op
 * in demo mode, while building (the deployment being built is not live yet) and inside any
 * prerender. A draw already in flight from this instance is not asked for again. Callers run it off
 * the response path (`after()`, or inside an action's effects).
 */
export async function fireDraws(jobs: DrawJob[]): Promise<void> {
  if (!jobs.length || isDemoMode() || process.env.NEXT_PHASE === "phase-production-build" || inPrerender()) return;
  const { fresh, keys } = claim(jobs, Date.now());
  if (!fresh.length) return;
  try {
    await post(fresh);
  } catch (error) {
    for (const key of keys) inFlight.delete(key);
    logEvent("warn", "share cards: the draw route was not reached", { error: (error as Error)?.message ?? String(error) });
  }
}

/** Fire the draws due for these images (missing or past their refresh; all when forced). */
export async function drawDue(images: Array<ResolvedShareImage | null>, opts: { force?: boolean } = {}): Promise<void> {
  await fireDraws(await dueDraws(images, opts));
}

/** Resolve requests and fire the due draws, after the response. Never throws, never waits. */
export function drawLater(requests: ShareImageRequest[], opts: { force?: boolean } = {}): void {
  if (!requests.length) return;
  after(() =>
    callService(requestShareImages, { requests })
      .then(({ data }) => drawDue(data, opts))
      .catch(() => undefined),
  );
}

/** What a new vote sets off: the pair's, its show's and its speaker's `vote` images. For a vote's effects (already after the response). */
export async function drawVoteShareImages(pair: { podcastId: string; nomineeProfileId: string }): Promise<void> {
  const { data: requests } = await callService(voteShareImageRequests, pair);
  if (!requests.length) return;
  const { data } = await callService(requestShareImages, { requests });
  await drawDue(data);
}

/**
 * Redraw every stored image of a page named by ids, after the response: what a content change the
 * images state (the admin's share overrides, a link change) calls, since a redraw overwrites each
 * image at its fixed address.
 */
export function redrawStoredShareImages(ids: Parameters<typeof storedShareImageRequestsByIds>[1]): void {
  after(() =>
    callService(storedShareImageRequestsByIds, ids)
      .then(({ data: requests }) => (requests.length ? callService(requestShareImages, { requests }) : { data: [] }))
      .then(({ data }) => drawDue(data, { force: true }))
      .catch(() => undefined),
  );
}
