import { cache } from "react";
import { cacheLife } from "next/cache";
import { after } from "next/server";
import { callService } from "@/lib/services/callService";
import { ogFallback, resolveOgImage, resolvePage, type OgResolution, type OgResolveInput, type ResolvedOgImage, type ResolvedPage } from "@/services/shareCards";
import { isDemoMode } from "@/mocks/demo/flags";
import { fireDraws } from "./draws";
import type { ShareImageRef } from "@/lib/share-templates/registry";
import { degradedIf, nullOnFailure } from "@/app/_shared/lib/nullOnFailure";

/**
 * The page the chain draws from (`resolvePage`), entity tier, for a caller that has not read it in its
 * own statement (`loadOgImage`'s `page`). A failed read is held seconds and read again by the chain.
 */
async function cachedOgPage(ref: ShareImageRef): Promise<{ page: ResolvedPage | null } | null> {
  "use cache";
  cacheLife("entity");
  // Held even while the page is saved (`inSave: "hole"`): the og chain feeds only the streamed metadata.
  return nullOnFailure("og page", async () => ({ page: (await callService(resolvePage, ref)).data }), { page: ref.page, ...ref.ids }, undefined, {
    inSave: "hole",
  });
}

/** One read per request for a page, whoever asks (the metadata, the JSON-LD): keyed by the ref's JSON. */
const ogPageOnce = cache((key: string) => cachedOgPage(JSON.parse(key) as ShareImageRef));

/**
 * The page facts the og chain draws from, read now by the page's ref, so a page whose own statements
 * do not carry them starts this read in its first wave instead of after its gate (the poll page's
 * `startPageReads`): hand the promise to `loadOgImage` as `page`. `undefined` when the read failed
 * (the chain reads it again) and in demo mode (the chain reads none there).
 */
export function startOgPage(ref: ShareImageRef): Promise<ResolvedPage | null | undefined> {
  if (isDemoMode()) return Promise.resolve(undefined);
  return ogPageOnce(JSON.stringify(ref)).then(
    (held) => (held ? held.page : undefined),
    () => undefined,
  );
}

/**
 * The og chain's answer, entity tier: the storage checks run once per lifetime, not per request.
 * An answer the chain could not be sure of (a failed read, a storage check that could not tell) is
 * held for seconds, so a fallback image is not served for the tier.
 */
async function cachedOgImage(ref: ShareImageRef, input: OgResolveInput, page?: ResolvedPage | null): Promise<OgResolution | null> {
  "use cache";
  cacheLife("entity");
  return nullOnFailure(
    "og image",
    async () => {
      const held = page !== undefined ? { page } : isDemoMode() ? null : await ogPageOnce(JSON.stringify(ref));
      const { data: resolution } = await callService(resolveOgImage, { ref, ...input, ...(held ? { page: held.page } : {}) });
      return degradedIf(resolution, resolution.failed ? ["og chain"] : []);
    },
    { page: ref.page, ...ref.ids },
    undefined,
    // A storage probe that could not tell (a timeout, a 429 or 5xx) must not keep a URL from being
    // saved: its stand-in image reaches only the streamed metadata.
    { inSave: "hole" },
  );
}

/**
 * A page's og:image (every page with share images: nomination, podcast, profile,
 * episode, poll). The chain is the registry's (`ogImageSteps`), checked against
 * storage on the server; images it wanted but found missing are handed to the
 * draw route here, outside the cache, so the next crawl finds them. `page`: the
 * page facts the caller already read in its own statement (the nomination page's
 * entity statement); `undefined` (or a promise of it: that read failed) and the
 * chain reads them itself.
 */
export async function loadOgImage(ref: ShareImageRef, input: OgResolveInput, page?: Promise<ResolvedPage | null | undefined>): Promise<ResolvedOgImage> {
  return ogImageOnce(JSON.stringify([ref, input]), page ? await page : undefined);
}

/** The chain once per request (the page's metadata and its JSON-LD both ask), keyed by its arguments' JSON and the held page. */
const ogImageOnce = cache(async (key: string, page: ResolvedPage | null | undefined): Promise<ResolvedOgImage> => {
  const [ref, input] = JSON.parse(key) as [ShareImageRef, OgResolveInput];
  const resolution = await cachedOgImage(ref, input, page);
  if (!resolution) return ogFallback(input);
  if (resolution.missing.length) after(() => fireDraws(resolution.missing.map((request) => ({ request }))));
  return resolution.image;
});
