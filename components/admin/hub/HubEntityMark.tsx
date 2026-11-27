// components/admin/hub/HubEntityMark.tsx
import React from "react";
import { PersonMark, ShowMark } from "@/components/explore-delphi/Marks";
import type { HubEntity } from "./types";
import h from "./hub.module.css";
import { imageUrlOr } from "@/lib/images/renderable";

/** Marks are sized by the ancestor: `.headMark > span` (f42's pattern). A person is
 *  never given the podcast placeholder (g66), so a missing image resolves to null. */
function proxied(url: string | null | undefined): string | null {
  if (!url) return null;
  // imageUrlOr's default fallback is the PODCAST placeholder, which it also
  // returns for a bare filename. Ask for no fallback and treat the empty string as
  // "no image", so a person gets their initials instead of podcast art (g66).
  const out = imageUrlOr(url, "");
  return out || null;
}

export function HubEntityMark({ entity }: { entity: HubEntity }) {
  if (entity.kind === "podcast" && entity.podcast) {
    return <span className={h.headMark}><ShowMark name={entity.podcast.name} image={proxied(entity.podcast.imageUrl)} /></span>;
  }
  if (entity.kind === "speaker" && entity.speaker) {
    return <span className={h.headMark}><PersonMark name={entity.speaker.name} image={proxied(entity.speaker.imageUrl)} /></span>;
  }
  return (
    <span className={`${h.headMark} ${h.headPair}`}>
      {entity.speaker && <PersonMark name={entity.speaker.name} image={proxied(entity.speaker.imageUrl)} />}
      {entity.podcast && <ShowMark name={entity.podcast.name} image={proxied(entity.podcast.imageUrl)} />}
    </span>
  );
}
