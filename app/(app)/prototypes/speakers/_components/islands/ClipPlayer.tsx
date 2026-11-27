"use client";

import { useCallback, useState } from "react";
import { Play } from "lucide-react";
import { AvatarPhoto } from "@/app/_shared/primitives/AvatarPhoto";
import { cn } from "@/utils/utils";
import s from "../endgame.module.css";

/**
 * A YouTube video as a still until someone asks for it (spec §5): the iframe, and all of YouTube's
 * player, loads only on click, from youtube-nocookie.com, at the given second.
 */
export function ClipPlayer({
  youtubeId,
  startSec,
  title,
  thumbSrc,
  featured = false,
}: {
  youtubeId: string;
  startSec: number;
  title: string;
  thumbSrc: string | null;
  featured?: boolean;
}) {
  const [playing, setPlaying] = useState(false);
  const play = useCallback(() => setPlaying(true), []);
  return (
    <div className={cn(s.player, featured && s.playerFeatured)}>
      {playing ? (
        <iframe
          className={s.playerFrame}
          src={`https://www.youtube-nocookie.com/embed/${youtubeId}?autoplay=1&rel=0&start=${startSec}`}
          title={title}
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
        />
      ) : (
        <button type="button" className={s.playerButton} onClick={play} aria-label={`Play: ${title}`}>
          {thumbSrc ? (
            <AvatarPhoto
              src={thumbSrc}
              alt=""
              fill
              sizes={featured ? "(max-width: 900px) 100vw, 700px" : "(max-width: 640px) 100vw, 340px"}
              className={s.playerThumb}
            />
          ) : null}
          <span className={s.playerShade} aria-hidden />
          <span className={s.playerGlyph} aria-hidden>
            <Play className="h-7 w-7" fill="currentColor" />
          </span>
        </button>
      )}
    </div>
  );
}
