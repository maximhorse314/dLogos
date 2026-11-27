import Image from "next/image";
import m from "@/app/_shared/sections/nominationCard/marks.module.css";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";

/**
 * A landing face (featured poster, trending rails) that falls back to
 * initials when the image dies — X avatars 404 upstream without warning. The
 * Pages components flipped a `failed` state on `onError`; here the initials are
 * always drawn under the picture, and the site's one fallback path
 * (`ImageFallbacks`) hides a picture that fails. `next/image` at a fixed size,
 * no `sizes` (a 1x/2x srcset).
 */
export function LandingFace({
  src,
  initials,
  shell,
  inner,
  initialsClass,
  size,
  decorative = false,
}: {
  src: string;
  initials: string;
  shell: string;
  inner: string;
  initialsClass: string;
  /** The rendered box in CSS px. */
  size: number;
  /** aria-hidden on the whole mark (the trending rows name the person in text). */
  decorative?: boolean;
}) {
  return (
    <span className={shell} aria-hidden={decorative || undefined}>
      <span className={inner}>
        {src ? (
          <span className={m.stack}>
            <span className={initialsClass}>{initials}</span>
            <Image className={m.face} src={src} alt="" width={size} height={size} />
          </span>
        ) : (
          <span className={initialsClass}>{initials}</span>
        )}
      </span>
    </span>
  );
}

/**
 * A landing show plate (featured poster, trending rails): the site's one podcast mark,
 * `ShowArtwork` (the show's initials tile under its art), inside the plate's own frame.
 */
export function LandingShow({
  src,
  name,
  shell,
  inner,
  size,
  decorative = false,
}: {
  src: string;
  name: string;
  shell: string;
  inner: string;
  /** The rendered box in CSS px. */
  size: number;
  /** aria-hidden on the whole mark (the trending rows name the show in text). */
  decorative?: boolean;
}) {
  return (
    <span className={shell} aria-hidden={decorative || undefined}>
      <span className={inner}>
        <ShowArtwork name={name} src={src} width={size} className="rounded-none" />
      </span>
    </span>
  );
}
