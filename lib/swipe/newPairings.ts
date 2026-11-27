import { categoryDomainOf } from "@/constants/categories";
import type { SpinScopeData } from "@/lib/spin/scopeLogic";
import type { SwipeRoomData } from "./types";

const bare = (handle?: string | null) => (handle ?? "").replace(/^@/, "").toLowerCase();
const domainsOf = (categories?: string[]) =>
  Array.from(new Set((categories ?? []).map(categoryDomainOf).filter((d): d is string => d !== null)));

/**
 * Pairings for the page nobody has asked for yet, as rooms: the page's side held, the other side from what the
 * page's Spin offers once its real nominations are seen (its researched pairings, then the pool's nearest people or
 * shows). Only sides that are real profiles and podcasts here, since a vote needs both slugs. A right swipe on one
 * creates the nomination, as a Spin yes does.
 */
export function newPairingRooms(spin: SpinScopeData, nomineeProfileId: string | null): SwipeRoomData[] {
  const speakers = new Map(spin.speakers.map((sp) => [sp.key, sp]));
  const shows = new Map(spin.shows.map((sh) => [sh.key, sh]));
  const other = spin.lock === "show" ? (c: { speakerKey: string }) => c.speakerKey : (c: { showKey: string }) => c.showKey;
  const keys = Array.from(new Set([...spin.cards.filter((c) => !c.existing).map(other), ...spin.candidates]));
  const rooms: SwipeRoomData[] = [];
  for (const key of keys) {
    const speaker = spin.lock === "show" ? speakers.get(key) : speakers.get(spin.pinnedKey);
    const show = spin.lock === "show" ? shows.get(spin.pinnedKey) : shows.get(key);
    if (!speaker?.dlogosSlug || !show?.dlogosId || !show.dlogosSlug) continue;
    rooms.push({
      id: `${show.dlogosId}:${speaker.dlogosSlug}`,
      podcastId: show.dlogosId,
      podcastSlug: show.dlogosSlug,
      show: show.name,
      showImageRaw: show.imageUrl || null,
      guest: speaker.name,
      guestImageRaw: speaker.imageUrl || null,
      nomineeSlug: speaker.dlogosSlug,
      nomineeProfileId: spin.lock === "speaker" ? nomineeProfileId : null,
      xHandle: bare(speaker.xHandle),
      votes: 0,
      votes7d: 0,
      domains: domainsOf(show.categories),
      fresh: false,
      fill: true,
    });
  }
  return rooms;
}

