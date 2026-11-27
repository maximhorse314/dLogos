import { Fragment } from "react";
import Image from "next/image";
import s from "./nominate.module.css";

/** A socket is ~220 px wide: its plain `<img>`s (the teaser, a Shuffle's frames) load this optimizer width. */
export const SOCKET_IMAGE_W = 480;

/**
 * `prototypes/nominate/components/Art.tsx`, hook-free so it renders on the
 * server (and inside the few client islands that need it) through `next/image`.
 *
 * Same three states, same classes. What the original did with React state —
 * lift the skeleton once the image decodes, swap a broken image for initials —
 * is done ONCE for the whole page by `ArtWatcher` (the delegated `load`/`error`
 * listener), so no tile hydrates for it: it sets `data-art-state` on the
 * skeleton (`loaded` hides it, `failed` hides the image and shows the initials
 * the skeleton already holds). The skeleton sits under the image either way,
 * so a page with no JS still shows the photo.
 *
 * `src` is already proxied by the data layer (`liveData.ts`); proxying again
 * would proxy a proxy.
 */
export function Art({
  src,
  name,
  size,
  eager = false,
  high = false,
}: {
  src: string;
  /** Initials, drawn when there is no usable photo. */
  name: string;
  /** Rendered CSS width in px — picks the optimized variant. */
  size: number;
  /** The rails are a marquee: tiles are always about to enter view, so lazy
   *  loading would pop blank plates in mid-drift (the original's reasoning). */
  eager?: boolean;
  /** The LCP candidates (the sockets, the pair chip, the rails' first tiles): fetched first
   *  (`fetchPriority="high"`, eager; `priority` is deprecated since Next 16). */
  high?: boolean;
}) {
  if (!src) return <span className={s.tileFallback}>{name}</span>;
  return (
    /* Keyed on the source: ArtWatcher marks these nodes in place, so a new
       image must get new nodes rather than inherit the old one's state. The
       initials are in the server's HTML, shown by CSS only once ArtWatcher
       marks the image failed: it writes one attribute, never text, so a mark
       made before the island hydrates cannot fail hydration (React #418). */
    <Fragment key={src}>
      <span className={s.artSkeleton} aria-hidden="true" data-art-skeleton="">
        <span className={s.tileFallback}>{name}</span>
      </span>
      <Image
        src={src}
        alt=""
        width={size}
        height={size}
        className={s.artLoaded}
        data-art-fallback={name}
        fetchPriority={high ? "high" : undefined}
        loading={high || eager ? "eager" : "lazy"}
      />
    </Fragment>
  );
}
