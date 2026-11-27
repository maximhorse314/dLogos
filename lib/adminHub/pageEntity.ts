// components/admin/hub/pageEntity.ts
//
// The three live pages' own `HubEntity`. The /admin tab builds one from a search
// hit (data/liveSearch.ts); a page already HAS its subject, so it builds one from
// what it rendered — the same shape, no request.
//
// EVERY BUILDER RETURNS null RATHER THAN A PARTIAL ENTITY. Each hub route
// addresses its subject by uuid and rejects a missing ref, so an entity without
// one is a hub whose every read 400s. The page renders no button instead, which is
// the honest reading: this page cannot be identified.
//
// Images are passed through as the page holds them and proxied at the mark
// (HubEntityMark), which asks for no fallback so a person is never given podcast
// art (g66). Do not proxy here — a podcast list endpoint's artwork is already
// proxied and proxying it twice 404s (g67).

import { SITE_URL } from "@/lib/seo";
import { profileUrl } from "@/lib/seo/profileUrl";
import { generatePodGuestUrl } from "@/utils/utils";
import type { HubEntity } from "@/lib/adminHub/entity";

export interface PodcastEntityInput {
  id: string | null | undefined;
  slug: string | null | undefined;
  name: string | null | undefined;
  imageUrl?: string | null;
}

export interface SpeakerEntityInput {
  id: string | null | undefined;
  slug?: string | null;
  name: string | null | undefined;
  xHandle?: string | null;
  imageUrl?: string | null;
}

const clean = (v: string | null | undefined): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

export function podcastHubEntity(p: PodcastEntityInput): HubEntity | null {
  const id = clean(p.id);
  const slug = clean(p.slug);
  const name = clean(p.name);
  if (!id || !slug || !name) return null;
  return {
    kind: "podcast",
    key: id,
    name,
    href: `${SITE_URL}/podcasts/${slug}`,
    podcast: { id, slug, name, imageUrl: p.imageUrl ?? null },
  };
}

export function speakerHubEntity(s: SpeakerEntityInput): HubEntity | null {
  const id = clean(s.id);
  const name = clean(s.name);
  if (!id || !name) return null;
  const slug = clean(s.slug);
  const xHandle = clean(s.xHandle);
  // Slug-first: an X-less speaker has no handle to link by (d10).
  const segment = slug ?? xHandle;
  if (!segment) return null;
  return {
    kind: "speaker",
    key: id,
    name,
    href: `${SITE_URL}${profileUrl(segment)}`,
    speaker: { id, slug: slug ?? "", name, xHandle, imageUrl: s.imageUrl ?? null },
  };
}

export function nominationHubEntity(p: PodcastEntityInput, s: SpeakerEntityInput): HubEntity | null {
  const podcast = podcastHubEntity(p);
  const speaker = speakerHubEntity(s);
  if (!podcast?.podcast || !speaker?.speaker) return null;
  const segment = clean(s.slug) ?? clean(s.xHandle);
  if (!segment) return null;
  return {
    kind: "nomination",
    key: `${podcast.podcast.id}:${speaker.speaker.id}`,
    name: `${speaker.name} on ${podcast.name}`,
    href: `${SITE_URL}${generatePodGuestUrl(podcast.podcast.slug, segment)}`,
    podcast: podcast.podcast,
    speaker: speaker.speaker,
  };
}
