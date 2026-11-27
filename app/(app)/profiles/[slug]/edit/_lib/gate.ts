import { notFound, permanentRedirect } from "next/navigation";
import { loadLegacyProfileSlug, loadProfileGate, normalizeSlug, type ProfileRow } from "../../_lib/loaders";

/**
 * The settings page's gate: the profile page's one-read gate (`loadProfileGate`, `cache()`d, so
 * `generateMetadata`, the signed-out answer and the viewer hole share one read). An unknown slug is a
 * real 404; a username or X handle in the slug position is one permanent hop to the slug's settings
 * page; a failed read throws to `error.tsx`.
 */
export async function settingsGate(routeSlug: string): Promise<{ profile: ProfileRow; slug: string; profileHref: string }> {
  const gate = await loadProfileGate(routeSlug);
  if (gate.kind === "missing") {
    const canonical = await loadLegacyProfileSlug(routeSlug);
    if (canonical) permanentRedirect(`/profiles/${encodeURIComponent(canonical)}/edit`);
    notFound();
  }
  if (gate.kind === "unavailable") throw new Error("profile_lookup_unavailable");
  const slug = gate.profile.slug ?? normalizeSlug(routeSlug);
  return { profile: gate.profile, slug, profileHref: `/profiles/${encodeURIComponent(slug)}` };
}
