import { useEffect, useSyncExternalStore } from "react";
import type { Crowd } from "@/lib/spin/crowd";
import { voteTarget } from "@/lib/spin/spinVote";
import type { SpinLanding } from "@/lib/spin/types";
import { loadPlayRoom } from "../actions";

/**
 * The real rooms of the pairings on screen, one tab-wide store: a page's Spin and its Swipe read the
 * same pairing once (Swipe's cards open Spin's room). Read through the `loadPlayRoom` Server Action
 * when a pairing first shows, again after 30 s, and at once after a vote (`refreshRoom`).
 */

const FRESH_MS = 30_000;
type Entry = { crowd: Crowd | null; at: number; loading: boolean };
const rooms = new Map<string, Entry>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());
const keyOf = (podcastId: string, nominee: string) => `${podcastId}:${nominee}`;

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

async function read(podcastId: string, nominee: string, force = false): Promise<void> {
  const key = keyOf(podcastId, nominee);
  const entry = rooms.get(key);
  if (entry?.loading || (!force && entry && Date.now() - entry.at < FRESH_MS)) return;
  rooms.set(key, { crowd: entry?.crowd ?? null, at: entry?.at ?? 0, loading: true });
  const result = await loadPlayRoom({ podcastId, nominee }).catch(() => null);
  // A failed read keeps what the room showed; the next mount asks again.
  rooms.set(key, { crowd: result?.success && result.data ? result.data : (entry?.crowd ?? null), at: result?.success ? Date.now() : 0, loading: false });
  emit();
}

/** Read a pairing's room again now: a vote, or a clip, just landed on it. */
export function refreshRoom(podcastId: string, nominee: string): void {
  void read(podcastId, nominee, true);
}

/** The real room for a pairing: who has backed it, what they wrote, how many. Null while it loads, and for a pairing that cannot take votes. */
export function useSpinRoom(landing: SpinLanding | null): Crowd | null {
  const target = landing ? voteTarget(landing) : null;
  const podcastId = target?.podcast.id ?? "";
  const nominee = target?.speaker.slug ?? "";
  const key = podcastId && nominee ? keyOf(podcastId, nominee) : null;
  const crowd = useSyncExternalStore(
    subscribe,
    () => (key ? (rooms.get(key)?.crowd ?? null) : null),
    () => null,
  );
  useEffect(() => {
    if (podcastId && nominee) void read(podcastId, nominee);
  }, [podcastId, nominee]);
  return crowd;
}
