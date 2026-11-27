import { render } from "@testing-library/react";
import { spinCards, spinShows, spinSpeakers } from "@/lib/spin/data";

const LOOKUP = { speakers: [], shows: [], notFound: { speakers: [], shows: [] } };

/** Every list of faces the arena asks the warming queue for, in the order asked. */
const asked: string[][] = [];

jest.mock("@/app/_shared/sections/play/spin/usePreload", () => ({
  usePreload: (urls: string[]) => {
    asked.push(urls);
    return { ready: true, progress: 1, loaded: new Set<string>(), failed: new Set<string>() };
  },
}));
jest.mock("next/navigation", () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), prefetch: jest.fn(), back: jest.fn() }) }));
jest.mock("@/app/_shared/sections/play/spin/useSpinVoting", () => ({
  useSpinRoom: () => null,
  useSpinVoting: () => ({ authOpen: false, setAuthOpen: jest.fn(), commit: jest.fn(), pendingVote: null, savedHere: null }),
}));
jest.mock("@/app/_shared/sections/play/spin/useSpinShareCard", () => ({ warmSpinShareCard: jest.fn() }));
jest.mock("../dlogosSearch", () => ({ useSlugLookup: () => LOOKUP }));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/lib/spin/sound", () => ({ readMuted: () => true, tick: jest.fn(), setMuted: jest.fn() }));

import { SpinArena } from "../SpinArena";

describe("/spin warms only what the first spin needs", () => {
  it("asks for ten faces up front, not the whole pool", () => {
    render(<SpinArena speakers={spinSpeakers} shows={spinShows} cards={spinCards} generated={{ speakers: [], cards: [] }} />);
    const everyFace = new Set([...spinSpeakers.map((x) => x.imageUrl), ...spinShows.map((x) => x.imageUrl)].filter(Boolean));
    const first = new Set(asked.flat());
    expect(everyFace.size).toBeGreaterThan(48);
    expect(first.size).toBeLessThanOrEqual(12);
    // The gate (the first list) is the first five home pairs' faces.
    expect(asked[0].length).toBeLessThanOrEqual(10);
  });
});
