import { useEffect, useEffectEvent, useRef, useState } from "react";
import { warmImage } from "@/app/_shared/islands/warmImages";
import type { SwipeRoom } from "@/lib/swipe/types";

/**
 * Faces warmed per round: enough for a spin to land somewhere new, few enough to stay inside the
 * `/_next/image` rate limit beside everything else on the page.
 */
export const WARM_PER_ROUND = 4;
/** The first round waits for the card on screen to settle. */
const FIRST_DELAY_MS = 1200;

/**
 * Photos already decoded in this tab, so a shuffle can flicker through faces
 * rather than initials (a 50ms frame never waits for a picture). Spin does the
 * same with its reels. Warms a batch from what is ahead once the deck is up
 * and `enabled` (held on screen a moment, the browser idle), and another whenever
 * `round` moves on (after each shuffle). Through the page's one warming queue.
 */
export function useWarmPhotos(rooms: readonly SwipeRoom[], ready: boolean, round: number, enabled = true): ReadonlySet<string> {
  const [warm, setWarm] = useState<ReadonlySet<string>>(() => new Set());
  const asked = useRef(new Set<string>());
  // Reads the rooms as they are when the batch is picked, without restarting the wait when they change.
  const warmBatch = useEffectEvent(() => {
    const fresh = rooms.filter((r) => r.guestImage && !asked.current.has(r.id));
    // A random batch, so a spin does not always show the same faces in deck order.
    for (let i = fresh.length - 1; i > 0; i -= 1) {
      const j = Math.floor(Math.random() * (i + 1));
      [fresh[i], fresh[j]] = [fresh[j], fresh[i]];
    }
    for (const room of fresh.slice(0, WARM_PER_ROUND)) {
      asked.current.add(room.id);
      void warmImage(room.guestImage as string).then((ok) => ok && setWarm((w) => new Set(w).add(room.id)));
    }
  });

  useEffect(() => {
    if (!ready || !enabled) return undefined;
    const t = setTimeout(() => warmBatch(), round === 0 ? FIRST_DELAY_MS : 0);
    return () => clearTimeout(t);
  }, [ready, round, enabled]);

  return warm;
}
