import { useEffect, useRef, useState } from "react";
import type { SwipeRoom } from "./types";

/** Faces warmed per round: enough for a varied spin, few enough not to compete with the card on screen. */
const PER_ROUND = 16;
/** The first round waits for the card on screen to settle. */
const FIRST_DELAY_MS = 1200;

/**
 * Photos already decoded in this tab, so a shuffle can flicker through faces
 * rather than initials (a 50ms frame never waits for a picture). Spin does the
 * same with its reels. Warms a batch from what is ahead once the deck is up,
 * and another whenever `round` moves on (after each shuffle).
 */
export function useWarmPhotos(rooms: readonly SwipeRoom[], ready: boolean, round: number): ReadonlySet<string> {
  const [warm, setWarm] = useState<ReadonlySet<string>>(() => new Set());
  const asked = useRef(new Set<string>());
  const roomsRef = useRef(rooms);
  roomsRef.current = rooms;

  useEffect(() => {
    if (!ready) return undefined;
    const t = setTimeout(() => {
      const fresh = roomsRef.current.filter((r) => r.guestImage && !asked.current.has(r.id));
      // A random batch, so a spin does not always show the same faces in deck order.
      for (let i = fresh.length - 1; i > 0; i -= 1) {
        const j = Math.floor(Math.random() * (i + 1));
        [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
      }
      for (const room of fresh.slice(0, PER_ROUND)) {
        asked.current.add(room.id);
        const img = new Image();
        img.onload = () => setWarm((w) => new Set(w).add(room.id));
        img.src = room.guestImage as string;
      }
    }, round === 0 ? FIRST_DELAY_MS : 0);
    return () => clearTimeout(t);
  }, [ready, round]);

  return warm;
}
