"use client";

import { useEffect, useState } from "react";
import { GoldRingAvatar } from "@/app/_shared/primitives/avatars";
import { isResolvableName, speakerAvatar } from "./speakerAvatar";

/**
 * A gold-ring avatar for a person known only by name (a title-parsed guest, a
 * transcript speaker): initials first, then their dLogos photo when the
 * profiles search finds a confident match — `useSpeakerAvatar`'s behaviour.
 * With an `imageUrl` it never searches.
 */
export function GuestAvatar({
  name,
  imageUrl,
  size,
}: {
  name: string;
  imageUrl?: string | null;
  size: "sm" | "md" | "lg" | "xl";
}) {
  const [found, setFound] = useState<string | null>(null);
  useEffect(() => {
    if (imageUrl || !isResolvableName(name)) return;
    let live = true;
    void speakerAvatar(name).then((url) => live && setFound(url));
    return () => {
      live = false;
    };
  }, [name, imageUrl]);
  return <GoldRingAvatar name={name} imageUrl={imageUrl ?? found} size={size} />;
}
