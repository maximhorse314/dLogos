import { LANE_LABEL, SPIN_LANES, type SpinLane } from "./research/lanes";
import type { SpinShow, SpinSpeaker } from "./types";

/**
 * Lanes, read off the data. Every person and show in the pool carries its own
 * `lanes` (research tags people; shows were tagged when the verified list was
 * built), so nothing here is a hand-kept per-key map that could fall behind a
 * pool of hundreds.
 */

/** key -> lanes for each side: the tag maps `poolForFilter` narrows with. */
export function laneMaps(speakers: SpinSpeaker[], shows: SpinShow[]): { speakers: Record<string, SpinLane[]>; shows: Record<string, SpinLane[]> } {
  return {
    speakers: Object.fromEntries(speakers.map((s) => [s.key, s.lanes ?? []])),
    shows: Object.fromEntries(shows.map((s) => [s.key, s.lanes ?? []])),
  };
}

export interface LaneTile {
  lane: SpinLane;
  label: string;
  /** The face or artwork the tile wears: the lane's most-followed person, else its first show. */
  coverUrl: string;
  people: number;
  rooms: number;
}

/** One tile per lane that has anyone in it, in the canonical lane order. */
export function laneTiles(speakers: SpinSpeaker[], shows: SpinShow[]): LaneTile[] {
  return SPIN_LANES.map((lane) => {
    const people = speakers.filter((s) => s.lanes?.includes(lane));
    const rooms = shows.filter((s) => s.lanes?.includes(lane));
    const face = [...people].sort((a, b) => (b.followers ?? 0) - (a.followers ?? 0))[0];
    return { lane, label: LANE_LABEL[lane], coverUrl: face?.imageUrl ?? rooms[0]?.imageUrl ?? "", people: people.length, rooms: rooms.length };
  }).filter((t) => t.people + t.rooms > 0);
}
