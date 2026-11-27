import { cache } from "react";
import { cacheLife } from "next/cache";
import { findLegacyProfileSlug, type ProfileGate } from "@/services/profiles";
import { getProfilePageEntity, type ProfilePageEntity } from "@/services/profiles/page";
import { callService } from "@/lib/services/callService";
import { overridesFromPageConfig } from "@/lib/share-templates/readOverrides";
import { rethrowNextErrors } from "@/app/_shared/lib/loaderUtils";
import { MISS_LIFE, nullOnFailure } from "@/app/_shared/lib/nullOnFailure";
import { timedQuery } from "./timing";

/**
 * SERVER-ONLY LOADERS for the profile page. Every loader is `cache()`-wrapped and takes
 * primitives only.
 *
 * The gate is the profile by SLUG (`profiles.slug`, unique): the 404, the `<head>`, the
 * speaker-vs-fan decision and the hero. It rides in the page's ENTITY statement (`services/profiles`
 * `getProfilePageEntity`: the gate, the shows the profile hosts, whether the person is nominated),
 * cached in the entity tier, keyed by the slug, so it starts in the request's first wave
 * (`firstWave.ts`). `missing` is the only 404; a failed read is `unavailable`, never a false "not found".
 */

/** The profile the page renders: `services/profiles`' gate shape. */
export type ProfileRow = ProfileGate;

export type ProfileGateResult = { kind: "ok"; profile: ProfileRow } | { kind: "missing" } | { kind: "unavailable" };

/** The URL segment as a slug: decoded, trimmed, lowercase (slugs are generated lowercase). */
export function normalizeSlug(raw: string): string {
  let value = raw;
  try {
    value = decodeURIComponent(raw);
  } catch {
    // A malformed escape: look it up as typed.
  }
  return value.trim().toLowerCase();
}

const NO_ENTITY: ProfilePageEntity = { gate: null, hosted: [], nominated: false };

/** The entity statement for a URL segment (normalized here, so every caller shares one read), or null when the read failed (logged). */
export const loadProfileEntity = (slug: string): Promise<ProfilePageEntity | null> => entityOnce(normalizeSlug(slug));

const entityOnce = cache(async (clean: string): Promise<ProfilePageEntity | null> => {
  if (!clean) return NO_ENTITY;
  try {
    return await timedQuery("entity", entityCached(clean), { slug: clean });
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[profile] entity failed", { slug: clean, error });
    return null;
  }
});

/** The entity statement, cached in the entity tier: the hero renders from it, so it is in the saved
 *  page. A miss is held briefly (`MISS_LIFE`), so a new profile is never a 404 for long; a failed read
 *  is `null`, held seconds (`nullOnFailure`). */
async function entityCached(slug: string): Promise<ProfilePageEntity | null> {
  "use cache";
  const read = await nullOnFailure("entity", async () => (await callService(getProfilePageEntity, { slug })).data, { page: "profile", slug });
  if (read?.gate) cacheLife("entity");
  else if (read) cacheLife(MISS_LIFE);
  else cacheLife("seconds");
  return read;
}

export const loadProfileGate = cache(async (slug: string): Promise<ProfileGateResult> => {
  const entity = await loadProfileEntity(slug);
  if (!entity) return { kind: "unavailable" };
  return entity.gate ? { kind: "ok", profile: entity.gate } : { kind: "missing" };
});

/**
 * The canonical slug of a profile addressed the legacy way — by username, then
 * by X handle (the order `lib/load-profiles.ts` resolves them for the Pages
 * route) — or null. Only asked after the slug itself missed, so a slug always
 * wins over another profile's username. The page 308s to the slug URL: shared
 * `/<username>` links, the speakers sitemap's username URLs and old handle
 * links keep working without the page ever rendering under a second address.
 */
export const loadLegacyProfileSlug = cache(async (segment: string): Promise<string | null> => {
  const clean = normalizeSlug(segment).replace(/^@/, "");
  if (!clean) return null;
  try {
    return (await legacyCached(clean))?.slug ?? null;
  } catch (error) {
    rethrowNextErrors(error);
    console.error("[profile] legacy lookup threw", { segment: clean, error });
    return null;
  }
});

/**
 * The legacy lookup, cached in the entity tier (a miss `MISS_LIFE`, a failed read seconds): the 404
 * path reads it, and a prerender of that path (the build's not-found sample, when the saved-page pick
 * failed) must not run an uncached read (Cache Components rejects one: "unstable value `Date.now()`").
 */
async function legacyCached(segment: string): Promise<{ slug: string | null } | null> {
  "use cache";
  const read = await nullOnFailure("legacy address", async () => ({ slug: (await callService(findLegacyProfileSlug, { segment })).data }), {
    page: "profile",
    segment,
  });
  if (read?.slug) cacheLife("entity");
  else if (read) cacheLife(MISS_LIFE);
  else cacheLife("seconds");
  return read;
}

/**
 * The profile the page renders, or null for a 404. Throws `profile_lookup_unavailable` when the
 * lookup could not run: never a false "not found"; each region's error boundary renders its failed
 * state and `generateMetadata` its plain head (page.md §2, "A failed read is never a 404").
 */
export const loadProfile = cache(async (slug: string): Promise<ProfileRow | null> => {
  const gate = await loadProfileGate(slug);
  if (gate.kind === "ok") return gate.profile;
  if (gate.kind === "missing") return null;
  throw new Error("profile_lookup_unavailable");
});

/** `share_overrides.seoDefaultVariant`, read the way the Pages route reads it. */
export function seoVariantOf(profile: ProfileRow): string | null {
  return overridesFromPageConfig(profile.page_config as never)?.seoDefaultVariant ?? null;
}
