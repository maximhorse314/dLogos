import Image from "next/image";
import s from "@/app/_shared/styles/explore.module.css";
import { initialsOf } from "../../lib/browseLogic";
import { SHOW_TILE_ON_DARK, ShowArtwork } from "../../primitives/avatars";
import m from "./marks.module.css";

/**
 * The browse pages' two colour-language marks: a gold ring is a PERSON, a
 * violet plate is a SHOW (`components/explore-delphi/Marks.tsx`, copied).
 * Hook-free, so the same markup renders on the server (cards, rails) and
 * inside the search island's client-rendered results. The plate's face is the
 * site's one podcast mark, `ShowArtwork`; its frame (sized by the surface's
 * CSS) stays this register's.
 *
 * Images are RENDER-READY (proxied in the loaders) and go through
 * `next/image`, which is the only thing that resizes pixels: the Pages marks
 * drew a raw `<img>` of whatever the proxy handed back — a 3000px artwork for
 * a 64px plate (app-router-performance.md §4a). No `sizes`: a fixed width gets
 * a 1x/2x srcset (two URLs) instead of one per configured width (17, ~3.7 kB
 * per mark, paid twice).
 *
 * A failed image falls back to the initials drawn under it, through the site's
 * one fallback path (`ImageFallbacks`), not a per-mark `onError` state.
 */
function Face({ src, name }: { src: string | null; name: string }) {
  if (!src) return <span className={s.markInitials}>{initialsOf(name)}</span>;
  return (
    <span className={m.stack}>
      <span className={s.markInitials} aria-hidden="true">
        {initialsOf(name)}
      </span>
      <Image className={`${s.markFace} ${m.face}`} src={src} alt="" width={96} height={96} />
    </span>
  );
}

export function PersonMark({ name, image }: { name: string; image: string | null }) {
  return (
    <span className={s.markPerson}>
      <span className={s.markSpacer}>
        <Face src={image} name={name} />
      </span>
    </span>
  );
}

/** `onDark`: the surface is dark in both themes (the closing band), so the tile wears its dark palette. */
export function ShowMark({ name, image, onDark = false }: { name: string; image: string | null; onDark?: boolean }) {
  return (
    <span className={s.markShow}>
      <span className={s.markSpacer}>
        <ShowArtwork name={name} src={image} width={96} className={s.markFace} initialsClassName={onDark ? SHOW_TILE_ON_DARK : undefined} />
      </span>
    </span>
  );
}
