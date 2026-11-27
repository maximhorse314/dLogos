/**
 * THE generator: draw the requested images on the server and upload them.
 *
 * Runs only in the draw route (`app/api/v2/share-images/draw`), the one server
 * function that carries the native canvas and the fonts. For each job: resolve
 * the page and the image's one key again; skip it when the object is not due
 * (it exists and is within its refresh; unless forced); read the facts, build,
 * draw on @napi-rs/canvas and upload, overwriting the same key (short cache,
 * `SHARE_IMAGE_CACHE_SECONDS`). A primary photo that did not load never stores a
 * degraded card; a dead fan avatar is drawn as initials (`renderCardJpeg`).
 * Never throws.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Db } from "@/db/client";
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
import { composerImagePath, publicShareImageUrl, shareImageEntry, SHARE_IMAGE_CACHE_SECONDS, SHARE_IMAGES_BUCKET } from "@/lib/share-templates/registry";
import { candidateAvailability } from "@/lib/share-templates/shared/availability";
import { statShareImage, type ProbeStat } from "@/lib/share-templates/probe";
import { logEvent } from "@/lib/errors";
import { drawJobKey } from "../keys";
import { isDue, locate, resolveFan, resolvePage } from "../resolve";
import type { DrawJob } from "../types";
import { drawInputs } from "./facts";
import { createImageLoader, renderCardJpeg } from "./render";

export interface DrawDeps {
  db: Db;
  storage: SupabaseClient;
  now: () => number;
  /** One HEAD on the image's URL: whether it exists and when it was last written. */
  exists: (url: string) => Promise<ProbeStat>;
}

const CACHE_SECONDS = String(SHARE_IMAGE_CACHE_SECONDS);

/** Draws in flight in this instance, by key: concurrent asks for one image share one draw. */
const inFlight = new Map<string, Promise<string | null>>();
/** A key whose draw failed is not retried here for a few minutes. */
const failedAt = new Map<string, number>();
const RETRY_AFTER_MS = 5 * 60_000;

async function upload(storage: SupabaseClient, path: string, jpeg: Buffer): Promise<void> {
  const { error } = await storage.storage.from(SHARE_IMAGES_BUCKET).upload(path, jpeg, { contentType: "image/jpeg", upsert: true, cacheControl: CACHE_SECONDS });
  if (error) throw new Error(error.message);
}


async function drawOne(deps: DrawDeps, job: DrawJob): Promise<string | null> {
  const page = await resolvePage(deps.db, job.request.ref);
  if (!page) return null;
  const fan = job.request.fan ? await resolveFan(deps.db, page, job.request.fan) : null;
  const entry = shareImageEntry(job.request.image);
  if (entry.scope === "fan" && !fan) return null;

  let path: string;
  if (job.compose) {
    const composed = composerImagePath({ ...job.request, ref: page.ref });
    if (!composed) return null;
    path = composed;
  } else {
    const where = locate(page, job.request, fan);
    if (!where) return null;
    path = where.path;
    if (!job.force && !isDue(where.request, await deps.exists(where.url), deps.now())) return null;
  }

  const inputs = await drawInputs(deps.db, page, job.compose ? { ...job.request, ref: page.ref } : job.request, fan);
  if (!inputs) return null;
  const available = candidateAvailability(inputs.item);
  if (!available.available) {
    logEvent("info", "share cards: withheld", { image: job.request.image, path, reason: available.reason });
    return null;
  }
  const jpeg = await renderCardJpeg(inputs.item, inputs.opts, createImageLoader(), job.request.theme === "dark" && entry.dark ? "dark" : "light");
  await upload(deps.storage, path, jpeg);
  return path;
}

function drawOnce(deps: DrawDeps, job: DrawJob): Promise<string | null> {
  const key = drawJobKey(job);
  const failed = failedAt.get(key);
  if (failed !== undefined && deps.now() - failed < RETRY_AFTER_MS) return Promise.resolve(null);
  let pending = inFlight.get(key);
  if (!pending) {
    const started = deps.now();
    pending = drawOne(deps, job)
      .then(
        (path) => {
          failedAt.delete(key);
          if (path) logEvent("info", "share cards: drew", { path, ms: deps.now() - started });
          return path;
        },
        (error) => {
          failedAt.set(key, deps.now());
          logEvent("warn", "share cards: could not draw", { image: job.request.image, error: (error as Error)?.message ?? String(error) });
          return null;
        },
      )
      .finally(() => inFlight.delete(key));
    inFlight.set(key, pending);
  }
  return pending;
}

/** Draw every job with these dependencies (concurrently, deduped). Returns the public URLs it wrote. Never throws. */
export async function drawWith(deps: DrawDeps, jobs: DrawJob[]): Promise<string[]> {
  const paths = await Promise.all(jobs.map((job) => drawOnce(deps, job)));
  return paths.filter((p): p is string => !!p).map((p) => publicShareImageUrl(p) ?? p);
}

/** THE draw (the draw route only): every job drawn and uploaded to storage. Returns the URLs it wrote. */
export function drawShareImages(db: Db, { jobs }: { jobs: DrawJob[] }): Promise<string[]> {
  return drawWith({ db, storage: createBackendServiceRoleClient(), now: Date.now, exists: statShareImage }, jobs);
}
