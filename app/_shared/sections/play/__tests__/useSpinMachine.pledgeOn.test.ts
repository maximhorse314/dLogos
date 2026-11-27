import { act, renderHook } from "@testing-library/react";

// The pledge step ships switched off. This suite turns it back on, so "flip one flag to restore it" stays true.
jest.mock("@/lib/spin/flowCopy", () => ({ ...jest.requireActual("@/lib/spin/flowCopy"), PLEDGE_STEP_ENABLED: true }));

import { TIMING, resolveLandings, seededRng } from "@/lib/spin/spinLogic";
import { useSpinMachine } from "../spin/useSpinMachine";
import type { SpinCard, SpinShow, SpinSpeaker, Verdict } from "@/lib/spin/types";

const speakers: SpinSpeaker[] = ["a", "b", "c"].map((k) => ({ key: k, name: `Speaker ${k}`, tagline: "t", imageUrl: `https://img/${k}.jpg`, dlogosSlug: null }));
const shows: SpinShow[] = ["p", "q"].map((k) => ({ key: k, name: `Show ${k}`, host: "h", imageUrl: `https://img/${k}.jpg`, dlogosId: null, dlogosSlug: null }));
const card = (speakerKey: string, showKey: string, verdict: Verdict): SpinCard => ({ speakerKey, showKey, verdict, headline: "H.", line: "One sentence.", sources: [], existing: null });
const landings = resolveLandings(speakers, shows, [card("a", "p", "hilarious"), card("b", "q", "absurd"), card("c", "p", "timely")]);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const machine = () => renderHook(() => useSpinMachine(landings, { rng: seededRng(11), pool: { speakers, shows } }));

describe("useSpinMachine with the pledge step switched on", () => {
  it("walks why, pledge, share, summary, and a submitted why asks for money next", () => {
    const { result } = machine();
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    act(() => result.current.yes());
    act(() => result.current.submit({ comment: "Ask about the primary.", recording: null }));
    act(() => jest.advanceTimersByTime(TIMING.yesHold));
    expect(result.current.phase).toBe("pledge");

    // A pledge with no money in it is not a pledge.
    act(() => result.current.pledge({ amount: 0, causeSlug: "kiva" }));
    expect(result.current.phase).toBe("pledge");
    act(() => result.current.pledge({ amount: 25.6, causeSlug: "kiva" }));
    expect(result.current.phase).toBe("pledged");
    act(() => jest.advanceTimersByTime(TIMING.pledgedHold));
    expect(result.current.phase).toBe("share");

    // Back from sharing returns to the pledge, which kept its amount.
    act(() => result.current.back());
    expect(result.current.phase).toBe("pledge");
    expect(result.current.votes[0].pledge).toEqual({ amount: 26, causeSlug: "kiva" });
    act(() => result.current.back());
    expect(result.current.phase).toBe("voice");

    act(() => result.current.skip());
    expect(result.current.phase).toBe("pledge");
    act(() => result.current.skip());
    act(() => result.current.skip());
    expect(result.current.phase).toBe("summary");
  });
});
