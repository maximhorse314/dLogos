// components/admin/hub/data/liveSearch.ts
//
// The live HubSearchSource: the SAME three endpoints the navbar's SearchOverlay
// and the browse pages already read, so the hub cannot disagree with them about
// what exists. No new search is built here.
//
// The mapping traps are the whole job, and each one is a bug that renders as
// something plausible rather than as an error:
//
//   · `/api/v2/podcasts` has ALREADY proxied its artwork — proxying it again 404s.
//   · a profile's `image_url` is RAW and very often a bare filename, so it goes
//     through `getAvatarImageUrl` FIRST; the proxy alone puts podcast placeholder
//     art on a human face (g66/g67).
//   · `profiles` has no `name` column (g140): compose first/last, fall back to
//     the username.
//   · `skipAutoCreate=true` is load-bearing. Without it that route Apify-CREATES
//     a profile for a handle-shaped query, so typing in the box would mint rows.

import { SITE_URL } from "@/lib/seo";
import { profileUrl } from "@/lib/seo/profileUrl";
import { getAvatarImageUrl } from "@/utils/utils";
import { imageUrlOr } from "@/lib/images/renderable";
import { hubPublicFetch } from "./hubFetch";
import type { HubEntity, HubEntityKind, HubSearchSource } from "../types";

const LIMIT = 10;
/** The endpoints' own floor; below it there is nothing to ask them. */
const MIN_CHARS = 2;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const str = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

/** Already proxied by the endpoint — passing it through the proxy again 404s. */
const podcastArtwork = (raw: unknown): string | null => str(raw);

function speakerAvatar(raw: unknown): string | null {
  const value = str(raw);
  if (!value) return null;
  const resolved = getAvatarImageUrl(value);
  if (!resolved) return null;
  try {
    return imageUrlOr(resolved);
  } catch {
    return null;
  }
}

function podcastEntity(row: Record<string, unknown>): HubEntity | null {
  const id = str(row.id);
  const name = str(row.name);
  const slug = str(row.slug);
  if (!id || !name || !slug) return null;
  return {
    kind: "podcast",
    key: id,
    name,
    href: `${SITE_URL}/podcasts/${slug}`,
    podcast: { id, slug, name, imageUrl: podcastArtwork(row.image_url) },
  };
}

function speakerEntity(row: Record<string, unknown>): HubEntity | null {
  const id = str(row.id);
  if (!id) return null;
  const first = str(row.first_name) ?? "";
  const last = str(row.last_name) ?? "";
  const name = [first, last].filter(Boolean).join(" ").trim() || str(row.username) || "";
  if (!name) return null;
  const slug = str(row.slug);
  const xHandle = str(row.x_handle);
  return {
    kind: "speaker",
    key: id,
    name,
    // Slug-first: an X-less speaker has no handle to link by (d10).
    href: `${SITE_URL}${profileUrl(slug ?? xHandle)}`,
    speaker: { id, slug: slug ?? "", name, xHandle, imageUrl: speakerAvatar(row.image_url) },
  };
}

function nominationEntity(row: Record<string, unknown>): HubEntity | null {
  // The endpoint's own id is `${podcastId}:${nominee_profile_id ?? handle}` — the
  // hub's key exactly, WHEN the profile resolved. A legacy row keyed on a handle
  // has no profile uuid, and every hub route needs one, so it is dropped rather
  // than offered as a page that cannot open.
  const [podcastId = "", profileId = ""] = (str(row.id) ?? "").split(":");
  if (!UUID.test(podcastId) || !UUID.test(profileId)) return null;

  const podcastName = str(row.podcast_name);
  const speakerName = str(row.speaker_name);
  const href = str(row.href);
  if (!podcastName || !speakerName || !href) return null;

  return {
    kind: "nomination",
    key: `${podcastId}:${profileId}`,
    name: `${speakerName} on ${podcastName}`,
    href: href.startsWith("http") ? href : `${SITE_URL}${href}`,
    podcast: {
      id: podcastId,
      slug: str(row.podcast_slug) ?? "",
      name: podcastName,
      imageUrl: podcastArtwork(row.podcast_image_url),
    },
    speaker: {
      id: profileId,
      slug: str(row.speaker_slug) ?? "",
      name: speakerName,
      xHandle: str(row.x_handle),
      imageUrl: speakerAvatar(row.speaker_image_url),
    },
  };
}

const rowsOf = (value: unknown, key: string): Record<string, unknown>[] => {
  if (Array.isArray(value)) return value as Record<string, unknown>[];
  const nested = (value as Record<string, unknown> | null)?.[key];
  return Array.isArray(nested) ? (nested as Record<string, unknown>[]) : [];
};

export function createLiveHubSearchSource(): HubSearchSource {
  return {
    async search(kind: HubEntityKind, query: string): Promise<HubEntity[]> {
      const q = query.trim();
      if (q.length < MIN_CHARS) return [];
      const encoded = encodeURIComponent(q);

      if (kind === "podcast") {
        const data = await hubPublicFetch<unknown>(`/api/v2/podcasts?search=${encoded}&limit=${LIMIT}`);
        return rowsOf(data, "podcasts").map(podcastEntity).filter((e): e is HubEntity => e !== null);
      }

      if (kind === "speaker") {
        // An @-prefixed query is a handle; anything else is a name.
        const param = q.startsWith("@") ? `x_handle=${encoded}` : `name=${encoded}`;
        const data = await hubPublicFetch<unknown>(`/api/v2/profiles/search?${param}&limit=${LIMIT}&skipAutoCreate=true`);
        // This route answers with the array as `data` itself, not under a key.
        return rowsOf(data, "profiles").map(speakerEntity).filter((e): e is HubEntity => e !== null);
      }

      const data = await hubPublicFetch<unknown>(`/api/v2/search/nominations?q=${encoded}&limit=${LIMIT}`);
      return rowsOf(data, "nominations").map(nominationEntity).filter((e): e is HubEntity => e !== null);
    },
  };
}
