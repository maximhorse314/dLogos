import { useState } from "react";

import { artThumb, img } from "@/prototypes/delphi-landing/components/hooks";
import s from "./wall.module.css";
import { initialsOf } from "./wallLogic";

/**
 * The page's colour language: a gold ring is a PERSON, a violet plate is a
 * SHOW. Same recipe as /explore, restated here so this surface owns its own
 * stylesheet.
 *
 * No opacity/skeleton gate on the image: an onLoad gate never fires for an
 * already-cached image and holds a loaded face invisible (the j366 race).
 */
function Face({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return <span className={s.markInitials}>{initialsOf(name)}</span>;
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element -- proxied and sized by the mark, matching the landing's pattern
    <img
      // An image that 404s BEFORE hydration never refires onError, so React's
      // handler misses it and the broken glyph sticks — read the settled state
      // at attach instead (the error-side twin of the cached-image race).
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
        <Face src={image ? img(image) : null} name={name} />
      </span>
    </span>
  );
}

/**
 * Show artwork goes through artThumb: megaphone/imgix ships max-w=3000 baked
 * in, which takes seconds to cold-render for a 56px tile.
 */
export function ShowMark({ name, image }: { name: string; image: string | null }) {
  return (
    <span className={s.markShow}>
      <span className={s.markSpacer}>
        <Face src={image ? artThumb(image, 160) : null} name={name} />
      </span>
    </span>
  );
}
