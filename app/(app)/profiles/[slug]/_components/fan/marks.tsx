import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { cn, getInitials } from "@/utils/utils";
import { resolveAvatarSrc, wellFormed, ShowArtwork } from "@/app/_shared/primitives/avatars";

/**
 * The fan view's two marks, server-rendered. The Pages view draws people with
 * the shadcn `Avatar` (a Radix client component: image, else initials after an
 * `onError`) and shows with `PodcastImage` (a client component with its own
 * error state). Here the initials sit underneath and the image on top; a photo
 * that fails is hidden (`ImageFallbacks`). A show is the shared `ShowArtwork`.
 */

/** shadcn `Avatar` + `AvatarFallback` as the fan view styles it (violet initials). */
export function PersonMark({
  name,
  imageUrl,
  size,
  className,
}: {
  name: string;
  imageUrl?: string | null;
  size: 40 | 44;
  className?: string;
}) {
  const src = resolveAvatarSrc(imageUrl);
  return (
    <span className={cn("relative flex shrink-0 overflow-hidden rounded-full", size === 40 ? "h-10 w-10" : "h-11 w-11", className)}>
      <span className="flex h-full w-full items-center justify-center rounded-full bg-gradient-to-br from-dld-violet to-dld-violetLight text-white text-xs">
        {wellFormed(getInitials(name))}
      </span>
      {src && <AvatarPhoto src={src} alt="" width={size} height={size} className="absolute inset-0 h-full w-full object-cover" />}
    </span>
  );
}

/** A show's mark at a fixed size: the shared `ShowArtwork` (initials tile when the art is missing or fails). */
export function ShowArt({ name, src, size }: { name?: string | null; src?: string | null; size: 40 | 44 }) {
  return <ShowArtwork name={name} src={src} alt="" width={size - 10} frameClassName={size === 40 ? "h-10 w-10" : "h-11 w-11"} />;
}
