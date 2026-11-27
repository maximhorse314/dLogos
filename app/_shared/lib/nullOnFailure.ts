import { cacheLife } from "next/cache";
import { rethrowNextErrors } from "./loaderUtils";
import { inRuntimeSave } from "./renderKind";
import type { LogContext } from "./timing";

/** How long a cached read may take before it is held as a failure: well inside Next's cache-fill
 *  timeout at build (90% of `staticPageGenerationTimeout`, 108 s here), which fails the page. */
export const HELD_READ_TIMEOUT_MS = 30_000;

/**
 * The lifetime of a cached miss ("no such row"): refreshed after 30 s, so a new row is never a 404
 * for long, yet kept the 5 minutes a prerender needs. An entry expiring sooner is dropped between a
 * build's cache-warming and final prerender ("Unexpected cache miss after cache warming"); `"seconds"`
 * is for a failed read only (docs/playbooks/caching.md §1).
 */
export const MISS_LIFE = { stale: 30, revalidate: 30, expire: 300 };

/**
 * A read's answer built partly from fallbacks because part of it failed (a section's stand-in, the
 * og chain's default image): served to this request, then held for seconds like a failure, so the
 * fallback is not cached for the tier. `failed` names the parts, for the log.
 */
export class Degraded<T> {
  constructor(
    readonly value: T,
    readonly failed: readonly string[],
  ) {}
}

/** `value`, marked `Degraded` when any part of it failed. */
export const degradedIf = <T>(value: T, failed: readonly string[]): T | Degraded<T> => (failed.length ? new Degraded(value, failed) : value);

/**
 * The body of every `"use cache"` read (docs/playbooks/caching.md §1): `read()`'s value, or `null`
 * when it throws or takes longer than `timeoutMs`, logged and held for seconds
 * (`cacheLife("seconds")`; the shortest lifetime in an entry wins, so a successful read keeps the
 * body's own tier). An error thrown inside `"use cache"` fails `next build` even when the caller
 * catches it; a seconds-lived entry is a per-request hole instead, read again at request time.
 * The caller turns `null` into its empty shape. A `Degraded` answer is unwrapped, logged and held
 * for seconds too. Only callable inside a `"use cache"` body.
 *
 * Except while a page is saved at runtime (`inRuntimeSave`: a URL's own page after its first visit,
 * or its revalidation): there a held failure would be omitted from the saved page, which then keeps
 * its tier's lifetime with that region a per-request hole. So the failure (or the degraded answer)
 * throws instead: the save fails and is discarded, the URL keeps its fallback shell or its previous
 * saved page, and the next visit tries again (docs/playbooks/caching.md §1). `inSave: "hole"` keeps
 * the hold there too, for a read whose stand-in shows nothing on the page (the og chain: its storage
 * probes can fail on a healthy page, and its image only reaches the streamed metadata).
 */
export async function nullOnFailure<T>(
  label: string,
  read: () => Promise<T | Degraded<T>>,
  ctx: LogContext,
  timeoutMs = HELD_READ_TIMEOUT_MS,
  { inSave = "fail" }: { inSave?: "fail" | "hole" } = {},
): Promise<T | null> {
  const failsSave = inSave === "fail" && inRuntimeSave();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`no answer in ${timeoutMs} ms`)), timeoutMs);
  });
  const { page, ...rest } = ctx;
  let answer: T | Degraded<T>;
  try {
    answer = await Promise.race([read(), timeout]);
  } catch (error) {
    rethrowNextErrors(error);
    if (failsSave) {
      console.error(`[${page}] ${label} failed; the page is not saved`, { ...rest, error });
      throw error;
    }
    console.error(`[${page}] ${label} failed; held for seconds`, { ...rest, error });
    cacheLife("seconds");
    return null;
  } finally {
    clearTimeout(timer);
  }
  if (!(answer instanceof Degraded)) return answer;
  if (failsSave) {
    console.error(`[${page}] ${label} degraded; the page is not saved`, { ...rest, failed: answer.failed });
    throw new Error(`[${page}] ${label} degraded (${answer.failed.join(", ")}): the page is not saved`);
  }
  console.error(`[${page}] ${label} degraded; held for seconds`, { ...rest, failed: answer.failed });
  cacheLife("seconds");
  return answer.value;
}
