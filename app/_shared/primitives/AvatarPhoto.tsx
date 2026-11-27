import Image, { type ImageProps } from "next/image";

/**
 * The one optimizer width every small mark asks for. A face is drawn at 24 to 64 px across a page
 * (fan hexes, voter stacks, board rows, podium rings); asked at its own size it is three or four
 * `/_next/image` URLs, each counted by the firewall's 200-per-10-s limit. At one width it is one
 * URL per screen density: 64 at 1x, 128 at 2x, sharp for the largest (64 px) mark on a 2x screen.
 * Both are in `next.config.js` `imageSizes`.
 */
export const MARK_REQUEST_PX = 64;

/**
 * The photo layer of an avatar or show mark: `next/image` drawn over what the mark draws
 * underneath (the initials, or the frame's own placeholder), in the same box. A photo that fails
 * (rotted X avatars 404 routinely) is hidden by the site's one fallback path, `ImageFallbacks`
 * (mounted in `RootDocument`), so what is under it shows instead of the browser's broken-image
 * icon. No per-image state or client boundary: the mark and this layer stay server components.
 *
 * A fixed-size photo up to `MARK_REQUEST_PX` wide is requested at `MARK_REQUEST_PX` and drawn at
 * its box (the caller's CSS sizes the image), so one face at several sizes is one request.
 */
export function AvatarPhoto({ alt, ...props }: Omit<ImageProps, "onError">) {
  const { width, height, fill, sizes } = props;
  const small = !fill && !sizes && typeof width === "number" && width <= MARK_REQUEST_PX;
  const request = small
    ? { width: MARK_REQUEST_PX, height: typeof height === "number" ? Math.round((height * MARK_REQUEST_PX) / width) : MARK_REQUEST_PX }
    : null;
  return <Image alt={alt} {...props} {...request} />;
}
