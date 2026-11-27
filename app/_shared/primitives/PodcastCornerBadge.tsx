import { clsx } from "clsx";
import { ShowArtwork } from "@/app/_shared/primitives/avatars";

/**
 * Small podcast-artwork badge pinned to a nomination avatar's corner: the way the app tells "this
 * person on this show" apart from "this person". Its art, or one initial when the art is missing
 * or fails (`ShowArtwork`). The parent must be `relative`. Used by the sidebar favorites and the
 * search overlay's Trending nominations row; nothing without art or a name.
 */
export function PodcastCornerBadge({ src, name, size }: { src: string | null | undefined; name: string | null | undefined; size: "sm" | "md" }) {
  if (!src && !name) return null;
  const px = size === "sm" ? 16 : 20;
  return (
    <span className={clsx("absolute -bottom-1 -right-1 block rounded ring-2 ring-white dark:ring-[#0e0b16]", size === "sm" ? "w-4 h-4" : "w-5 h-5")}>
      <ShowArtwork src={src ?? null} name={name ?? ""} width={px} className="rounded" />
    </span>
  );
}
