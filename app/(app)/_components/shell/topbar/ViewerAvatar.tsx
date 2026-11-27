import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { cn } from "@/utils/utils";

/**
 * `components/ui/avatar` (Root + Image + Fallback) as server markup. Radix
 * shows the fallback until the image loads, then only the image; here the
 * initials sit underneath and the image on top (an `AvatarPhoto`, which
 * is hidden if it fails (`ImageFallbacks`), so a broken image shows the initials).
 */
export function ViewerAvatar({
  src,
  fallback,
  sizePx,
  className,
  fallbackClassName,
}: {
  src: string | null;
  fallback: string;
  sizePx: number;
  className?: string;
  fallbackClassName?: string;
}) {
  return (
    <span className={cn("relative flex h-10 w-10 shrink-0 overflow-hidden rounded-full", className)}>
      <span className={cn("flex h-full w-full items-center justify-center rounded-full bg-muted", fallbackClassName)}>
        {fallback}
      </span>
      {src && (
        <AvatarPhoto
          src={src}
          alt=""
          width={sizePx}
          height={sizePx}
          className="absolute inset-0 aspect-square h-full w-full object-cover"
        />
      )}
    </span>
  );
}
