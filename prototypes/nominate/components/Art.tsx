import { useCallback, useState } from "react";
import s from "@/app/(standalone)/nominate/_components/nominate.module.css";

/**
 * One piece of artwork, with a loading skeleton and an initials fallback.
 * Every image on this surface goes through here so the two failure paths are
 * written once.
 *
 * The ref callback carries both states, and it is doing real work rather
 * than belt-and-braces. An image that fails BEFORE hydration never fires
 * React's onError, because the error event predates the handler being
 * attached, and the broken glyph then sits there forever (g95). The same
 * race applies to onLoad: a cached image decodes before React attaches the
 * handler, so a skeleton hidden only by onLoad would never lift. Reading
 * complete/naturalWidth at attach settles both.
 */
export function Art({ src, alt, name }: { src: string; alt: string; name: string }) {
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);

  const check = useCallback((node: HTMLImageElement | null) => {
    if (!node || !node.complete) return;
    if (node.naturalWidth === 0) setFailed(true);
    else setLoaded(true);
  }, []);

  if (src === "" || failed) {
    return <span className={s.tileFallback}>{name}</span>;
  }

  return (
    <>
      {loaded ? null : <span className={s.artSkeleton} aria-hidden="true" />}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={check}
        src={src}
        alt={alt}
        className={loaded ? s.artLoaded : s.artLoading}
        /* Eager, not lazy. The rails are a marquee: tiles are always about to
           enter view, so lazy loading pops blank plates in mid-drift, and the
           two pools are only 37 small thumbnails between them. */
        loading="eager"
        decoding="async"
        onLoad={() => setLoaded(true)}
        onError={() => setFailed(true)}
      />
    </>
  );
}
