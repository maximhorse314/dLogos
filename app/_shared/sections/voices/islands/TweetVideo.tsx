"use client";

import { useState } from "react";

/**
 * A tweet's video tile: the poster through our image optimizer, lazy, and the video itself only
 * after a tap.
 *
 * react-tweet's own `TweetMediaVideo` puts the poster on `<video poster>`, which loads at once, raw
 * from `pbs.twimg.com`, and cannot be overridden through its `components` prop (three posters were
 * ~147 KB of the nomination page's load). `cards.tsx` mounts this where a video-only tweet's media
 * tile goes: same tile shape, play in place, a link to the tweet on X.
 *
 * The poster sits over the tile's own placeholder (a quiet gradient under the play button), so a
 * poster that fails is hidden by `ImageFallbacks` and the placeholder shows, in the same box.
 */
export function TweetVideo({
  poster,
  src,
  type,
  tweetUrl,
  paddingBottom,
}: {
  /** A same-origin optimizer URL (`optimizedImageSrc`). */
  poster: string;
  src: string;
  type: string;
  tweetUrl: string;
  /** The tile's height as a percentage of its width, from the media's original size. */
  paddingBottom: number;
}) {
  const [playing, setPlaying] = useState(false);
  return (
    <div
      className="relative w-full overflow-hidden rounded-2xl bg-gradient-to-br from-gray-200 to-gray-300 dark:from-gray-800 dark:to-gray-950"
      style={{ paddingBottom: `${paddingBottom}%` }}
    >
      {playing ? (
        <video className="absolute inset-0 h-full w-full bg-black object-cover" controls autoPlay playsInline poster={poster}>
          <source src={src} type={type} />
        </video>
      ) : (
        <>
          {/* eslint-disable-next-line @next/next/no-img-element -- already an optimizer URL (optimizedImageSrc) */}
          <img src={poster} alt="" loading="lazy" decoding="async" className="absolute inset-0 h-full w-full object-cover" />
          <button
            type="button"
            aria-label="Play video"
            onClick={() => setPlaying(true)}
            className="absolute left-1/2 top-1/2 flex h-[67px] w-[67px] -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-4 border-white bg-[#1d9bf0] text-white transition-colors hover:bg-[#1a8cd8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1d9bf0]"
          >
            <svg viewBox="0 0 24 24" className="ml-[3px] h-[34px] w-[34px]" aria-hidden="true">
              <path d="M21 12L4 2v20l17-10z" fill="currentColor" />
            </svg>
          </button>
          <a
            href={tweetUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="absolute right-2 top-3 rounded-full bg-[rgba(15,20,25,0.75)] px-4 py-2 text-sm font-bold leading-4 text-white no-underline backdrop-blur-sm hover:bg-[rgba(39,44,48,0.75)]"
          >
            Watch on X
          </a>
        </>
      )}
    </div>
  );
}
