import type { CSSProperties } from "react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { resolveAvatarSrc, twoInitials } from "@/app/_shared/primitives/avatars";
import { cn } from "@/utils/utils";
import type { ShowRef } from "../_lib/schema";
import s from "./endgame.module.css";

/**
 * A show's artwork in the house violet plate (PodcastGradientBorder's recipe), sized by
 * --plate-size. The initials are always drawn underneath, so a failed image shows them.
 */
export function ShowPlate({
  show,
  size,
  sizes = "96px",
  alt = "",
  className,
}: {
  show: ShowRef;
  size?: number;
  sizes?: string;
  alt?: string;
  className?: string;
}) {
  const src = resolveAvatarSrc(show.artworkUrl);
  const style = size ? ({ "--plate-size": `${size}px` } as CSSProperties) : undefined;
  return (
    <span className={cn(s.plate, className)} style={style}>
      <span className={s.plateSpacer}>
        <span className={s.plateArt}>
          <span className={s.plateInitials} aria-hidden>
            {twoInitials(show.name)}
          </span>
          {src ? <AvatarPhoto src={src} alt={alt} fill sizes={sizes} className={s.plateImg} /> : null}
        </span>
      </span>
    </span>
  );
}
