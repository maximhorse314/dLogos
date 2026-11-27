import { useState } from "react";
import s from "@/app/_shared/styles/explore.module.css";
import { initialsOf } from "@/app/_shared/lib/browseLogic";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";

/**
 * The page's two colour-language marks: a gold ring is a PERSON, a violet
 * plate is a SHOW — the app-wide convention. Images fall back to initials on
 * error. Deliberately no skeleton/loaded gate: an opacity gate driven by
 * onLoad never fires for an already-cached image (the j366 race) and holds a
 * loaded face invisible, so the image simply renders.
 */
function Face({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return <span className={s.markInitials}>{initialsOf(name)}</span>;
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- the deck preloads this exact URL (useSwipeController), so the card paints the moment it turns
    <img
      // An image that 404s BEFORE hydration never refires onError, so React's
      // handler misses it and the broken glyph sticks — check the settled
      // state at attach (the error-side twin of the cached-image race, j366).
      ref={(node) => {
        if (node && node.complete && node.naturalWidth === 0) setFailed(true);
      }}
      className={s.markFace}
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
    />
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

/** The plate's face is the site's one podcast mark, `ShowArtwork`; `image` is the deck's preloaded optimizer URL. */
export function ShowMark({ name, image }: { name: string; image: string | null }) {
  return (
    <span className={s.markShow}>
      <span className={s.markSpacer}>
        <ShowArtwork name={name} src={image} width={96} unoptimized className={s.markFace} />
      </span>
    </span>
  );
}
