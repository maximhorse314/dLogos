import { serviceFail, serviceOk, type ServiceResult } from "@/lib/api/serviceResult";
import { getDb } from "@/db/client";
import { createHostProfile as createPersonHost } from "@/services/profiles/people";
import type { HostProfile } from "./types";

export type { HostedPodcast, HostProfile } from "./types";

// Transitional (2026-10-16): services/profiles (createHostProfile) and services/podcasts (hosting)
// replace this module; the adapter below serves the Admin Hub action until P8's switch merges, then
// this module is deleted. Do not use from new code.

/**
 * @deprecated `createHostProfile(db, input)` (services/profiles), with input checks in the caller's
 * `guard` and the search indexing as its effect. Kept, with both, for the Admin Hub action until it
 * switches (app/_shared/admin/hubActions.ts).
 */
export async function createHostProfile(
  _service: unknown,
  input: { name: unknown; x_handle?: unknown; image_url?: unknown },
): Promise<ServiceResult<{ created: boolean; profile: HostProfile }>> {
  const name = typeof input.name === "string" ? input.name.trim().replace(/\s+/g, " ") : "";
  if (!name || name.length > 200) return serviceFail(400, "invalid_name", "Enter the host's name.");
  const rawHandle = typeof input.x_handle === "string" ? input.x_handle.trim() : "";
  const handle = rawHandle ? rawHandle.replace(/^@+/, "").toLowerCase() : "";
  if (handle && !/^[a-z0-9_]{1,15}$/.test(handle)) {
    return serviceFail(400, "invalid_x_handle", "That X handle isn't valid — letters, numbers and _ only.");
  }
  const imageUrl = typeof input.image_url === "string" ? input.image_url.trim() : "";
  if (imageUrl && !/^https:\/\/\S+$/i.test(imageUrl)) return serviceFail(400, "invalid_image_url", "The image URL must start with https://.");

  let made: { person: HostProfile; created: boolean };
  try {
    const { person, created } = await createPersonHost(await getDb(), { name, xHandle: handle || null, imageUrl: imageUrl || null });
    made = { created, person: { id: person.id, slug: person.slug, first_name: person.first_name, last_name: person.last_name, x_handle: person.x_handle, image_url: person.image_url } };
  } catch (error) {
    console.error("[podcastHosts] profile create failed:", error);
    return serviceFail(500, "profile_create_failed", "Couldn't create the speaker — please try again.");
  }
  if (!made.created) return serviceOk({ created: false, profile: made.person }, "That speaker is already on dLogos — linked them.");

  // Best-effort: the row is the source of truth; search drift heals on the next sync.
  try {
    const [{ getElasticsearchClient }, { indexSpeaker }] = await Promise.all([
      import("@/services/elasticsearchClient"),
      import("@/services/elasticsearchService"),
    ]);
    await indexSpeaker(await getElasticsearchClient(), made.person as never);
  } catch (e) {
    console.error("[podcastHosts] speaker index failed (non-fatal):", e);
  }
  return serviceOk({ created: true, profile: made.person }, "Speaker created.");
}
