import { act, renderHook } from "@testing-library/react";
import { TIMING, resolveLandings, seededRng, timelineFor } from "@/lib/spin/spinLogic";
import { LEFT_FRAMES, RIGHT_FRAMES, useSpinMachine } from "../spin/useSpinMachine";
import type { SpinCard, SpinShow, SpinSpeaker, Verdict } from "@/lib/spin/types";

const speakers: SpinSpeaker[] = ["a", "b", "c", "d"].map((k) => ({
  key: k,
  name: `Speaker ${k}`,
  tagline: "t",
  imageUrl: `https://img/${k}.jpg`,
  dlogosSlug: null,
}));
const shows: SpinShow[] = ["p", "q", "r"].map((k) => ({
  key: k,
  name: `Show ${k}`,
  host: "h",
  imageUrl: `https://img/${k}.jpg`,
  dlogosId: null,
  dlogosSlug: null,
}));
const card = (speakerKey: string, showKey: string, verdict: Verdict): SpinCard => ({
  speakerKey,
  showKey,
  verdict,
  headline: "H.",
  line: "One sentence.",
  sources: [],
  existing: null,
});
const landings = resolveLandings(speakers, shows, [
  card("a", "p", "hilarious"),
  card("b", "q", "absurd"),
  card("c", "r", "timely"),
  card("d", "p", "great_pick"),
]);

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

const machine = () => renderHook(() => useSpinMachine(landings, { rng: seededRng(11), pool: { speakers, shows } }));

describe("useSpinMachine", () => {
  it("idles until the button is pressed", () => {
    const { result } = machine();
    expect(result.current.phase).toBe("idle");
    expect(result.current.pull).toBeNull();
  });

  it("decides the landing at the press and builds both reels around it", () => {
    const { result } = machine();
    act(() => result.current.spin());
    const pull = result.current.pull;
    expect(result.current.phase).toBe("spinning");
    expect(pull?.leftSeq).toHaveLength(LEFT_FRAMES);
    expect(pull?.rightSeq).toHaveLength(RIGHT_FRAMES);
    expect(pull?.leftSeq.at(-1)).toBe(pull?.landing.speaker.key);
    expect(pull?.rightSeq.at(-1)).toBe(pull?.landing.show.key);
  });

  it("lands the person first, then the show, then stamps, then reveals, on the clock", () => {
    const { result } = machine();
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.leftLock - 1));
    expect(result.current.phase).toBe("spinning");
    act(() => jest.advanceTimersByTime(1));
    expect(result.current.phase).toBe("leftLocked");
    act(() => jest.advanceTimersByTime(TIMING.rightLock - TIMING.leftLock));
    expect(result.current.phase).toBe("locked");
    act(() => jest.advanceTimersByTime(TIMING.stamp - TIMING.rightLock));
    expect(result.current.phase).toBe("stamp");
    act(() => jest.advanceTimersByTime(TIMING.reveal - TIMING.stamp));
    expect(result.current.phase).toBe("reveal");
  });

  it("ignores the button and both verdicts while a pull is in flight", () => {
    const { result } = machine();
    act(() => result.current.spin());
    const first = result.current.pull?.id;
    act(() => result.current.spin());
    act(() => result.current.yes());
    act(() => result.current.no());
    expect(result.current.pull?.id).toBe(first);
    expect(result.current.decisions).toHaveLength(0);
    expect(result.current.phase).toBe("spinning");
  });

  it("a no is the next pull: recorded, and the reels are already running on a new pair", () => {
    const { result } = machine();
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    const refused = result.current.pull?.landing.id;
    act(() => result.current.no());
    expect(result.current.decisions).toEqual([{ landingId: refused, action: "no", comment: "", recorded: false }]);
    expect(result.current.phase).toBe("spinning");
    expect(result.current.pull?.landing.id).not.toBe(refused);
    expect(result.current.pull?.id).toBe(2);
  });

  it("a yes is counted at once and opens the say-why screen", () => {
    const { result } = machine();
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    const backed = result.current.pull?.landing.id;
    act(() => result.current.yes());
    expect(result.current.phase).toBe("voice");
    expect(result.current.decisions).toEqual([{ landingId: backed, action: "yes", comment: "", recorded: false }]);
    // Nothing times out of the say-why screen: it waits for the fan.
    act(() => jest.advanceTimersByTime(60000));
    expect(result.current.phase).toBe("voice");
  });

  it("skip passes on the why with the yes still counted, and means nothing at rest", () => {
    const { result } = machine();
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    act(() => result.current.yes());
    expect(result.current.phase).toBe("voice");
    act(() => result.current.skip());
    // The pledge step is switched off, so the why hands straight to sharing.
    expect(result.current.phase).toBe("share");
    expect(result.current.decisions).toEqual([expect.objectContaining({ action: "yes", comment: "", recorded: false })]);
    act(() => result.current.skip());
    expect(result.current.phase).toBe("summary");
    // There is nothing after the summary to skip to.
    act(() => result.current.skip());
    expect(result.current.phase).toBe("summary");
  });

  it("submitting the why puts it on the vote, celebrates, then moves on to sharing", () => {
    const { result } = machine();
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    const backed = result.current.pull?.landing.id;
    act(() => result.current.yes());
    act(() => result.current.submit({ comment: "  Ask about the primary.  ", recording: null }));
    expect(result.current.phase).toBe("yes");
    expect(result.current.decisions).toEqual([
      { landingId: backed, action: "yes", comment: "Ask about the primary.", recorded: false },
    ]);
    act(() => jest.advanceTimersByTime(TIMING.yesHold));
    expect(result.current.phase).toBe("share");
    // The pair the flow is about does not change until the next pull.
    expect(result.current.pull?.landing.id).toBe(backed);
    expect(result.current.votes).toEqual([expect.objectContaining({ comment: "Ask about the primary.", pledge: null, shared: [] })]);
  });

  it("walks the line after a yes: why, share, summary, and spins out of the summary", () => {
    const { result } = machine();
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    act(() => result.current.yes());
    act(() => result.current.skip());
    expect(result.current.phase).toBe("share");

    // With the pledge step off there is no pledge screen, so a pledge call has nothing to act on.
    act(() => result.current.pledge({ amount: 25, causeSlug: "kiva" }));
    expect(result.current.phase).toBe("share");

    // Sharing twice to one place is one share, and it does not leave the screen.
    act(() => result.current.markShared("x"));
    act(() => result.current.markShared("x"));
    act(() => result.current.markShared("copy_link"));
    expect(result.current.phase).toBe("share");
    act(() => result.current.skip());
    expect(result.current.phase).toBe("summary");
    expect(result.current.votes).toEqual([expect.objectContaining({ pledge: null, shared: ["x", "copy_link"] })]);

    act(() => result.current.spin());
    expect(result.current.phase).toBe("spinning");
  });

  it("Back walks one step up the line, keeping what was done, and from the why takes the yes back", () => {
    const { result } = machine();
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    const card = result.current.pull?.landing.id;
    act(() => result.current.yes());
    act(() => result.current.skip());
    expect(result.current.phase).toBe("share");
    act(() => result.current.markShared("x"));
    act(() => result.current.back());
    expect(result.current.phase).toBe("voice");
    expect(result.current.votes[0].shared).toEqual(["x"]);
    // Back from the why: the card they voted on, choice open again, the yes taken back.
    act(() => result.current.back());
    expect(result.current.phase).toBe("reveal");
    expect(result.current.pull?.landing.id).toBe(card);
    expect(result.current.votes).toHaveLength(0);
    expect(result.current.decisions).toHaveLength(0);
    // Voting again counts once.
    act(() => result.current.yes());
    expect(result.current.votes).toHaveLength(1);
  });

  it("Back from the why after VOTE NOW returns to the home screen, the vote taken back", () => {
    const { result } = machine();
    act(() => result.current.voteFor(landings[2]));
    act(() => result.current.back());
    expect(result.current.phase).toBe("idle");
    expect(result.current.pull).toBeNull();
    expect(result.current.votes).toHaveLength(0);
  });

  it("from the summary, Vote now on a suggestion backs it at once, and Back returns to the summary", () => {
    const { result } = machine();
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    const first = result.current.pull?.landing.id;
    act(() => result.current.yes());
    act(() => result.current.skip());
    act(() => result.current.skip());
    expect(result.current.phase).toBe("summary");

    const suggestion = landings.find((l) => l.id !== first)!;
    act(() => result.current.voteFor(suggestion));
    expect(result.current.phase).toBe("voice");
    expect(result.current.votes.map((v) => v.landing.id)).toEqual([first, suggestion.id]);

    // Taking that yes back lands on the summary they came from, the earlier vote untouched.
    act(() => result.current.back());
    expect(result.current.phase).toBe("summary");
    expect(result.current.votes.map((v) => v.landing.id)).toEqual([first]);
    expect(result.current.decisions.map((d) => d.landingId)).toEqual([first]);
  });

  it("keeps every yes of the session for the summary, and SPIN escapes from any step", () => {
    const { result } = machine();
    for (const escapeFrom of ["voice", "share"] as const) {
      act(() => result.current.spin());
      act(() => jest.advanceTimersByTime(TIMING.reveal));
      act(() => result.current.yes());
      if (escapeFrom === "share") act(() => result.current.skip());
      expect(result.current.phase).toBe(escapeFrom);
    }
    expect(result.current.votes).toHaveLength(2);
    expect(new Set(result.current.votes.map((v) => v.landing.id)).size).toBe(2);
    // A no is not a vote.
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    act(() => result.current.no());
    expect(result.current.votes).toHaveLength(2);
  });

  it("a recorded clip counts as a why; an empty submit does nothing", () => {
    const { result } = machine();
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    act(() => result.current.yes());
    act(() => result.current.submit({ comment: "   ", recording: null }));
    expect(result.current.phase).toBe("voice");
    act(() => result.current.submit({ comment: "", recording: { blob: new Blob(["v"]), mediaType: "video" } }));
    expect(result.current.phase).toBe("yes");
    expect(result.current.decisions[0]).toMatchObject({ recorded: true, comment: "" });
  });

  it("SPIN on the say-why screen means counted, next: the vote stays and the reels run", () => {
    const { result } = machine();
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    const backed = result.current.pull?.landing.id;
    act(() => result.current.yes());
    act(() => result.current.spin());
    expect(result.current.phase).toBe("spinning");
    expect(result.current.pull?.landing.id).not.toBe(backed);
    expect(result.current.decisions).toEqual([{ landingId: backed, action: "yes", comment: "", recorded: false }]);
  });

  it("VOTE NOW backs the pair on screen without a pull, and only from rest (or the summary)", () => {
    const { result } = machine();
    const onScreen = landings[3];
    act(() => result.current.voteFor(onScreen));
    expect(result.current.phase).toBe("voice");
    expect(result.current.pull?.landing.id).toBe(onScreen.id);
    expect(result.current.votes).toEqual([expect.objectContaining({ landing: onScreen, comment: "", pledge: null })]);
    expect(result.current.decisions).toEqual([expect.objectContaining({ landingId: onScreen.id, action: "yes" })]);
    // Mid-flow it means nothing: the vote on the table is the one being worked on.
    act(() => result.current.voteFor(landings[4]));
    expect(result.current.votes).toHaveLength(1);
    // And the pair it backed does not come straight back on the next pull.
    act(() => result.current.spin());
    expect(result.current.pull?.landing.id).not.toBe(onScreen.id);
  });

  describe("settings", () => {
    it("one person left by settings is held from the very first pull, and every pull keeps them", () => {
      const only = speakers[1];
      const { result } = renderHook(() =>
        useSpinMachine(landings, { rng: seededRng(5), pool: { speakers, shows }, filter: { speakers: [only], shows } })
      );
      for (let i = 0; i < 4; i++) {
        act(() => (i === 0 ? result.current.spin() : result.current.no()));
        expect(result.current.pull?.held).toBe("speaker");
        expect(result.current.phase).toBe("leftLocked");
        expect(result.current.pull?.landing.speaker.key).toBe(only.key);
        // The left reel has nobody else to show.
        expect(new Set(result.current.pull?.leftSeq)).toEqual(new Set([only.key]));
        act(() => jest.advanceTimersByTime(timelineFor("speaker").reveal));
        expect(result.current.phase).toBe("reveal");
      }
    });

    it("a pool with several people spins through those people only", () => {
      const mine = speakers.slice(0, 2);
      const { result } = renderHook(() =>
        useSpinMachine(landings, { rng: seededRng(5), pool: { speakers, shows }, filter: { speakers: mine, shows } })
      );
      act(() => result.current.spin());
      expect(result.current.pull?.held).toBeNull();
      const keys = new Set(mine.map((m) => m.key));
      expect(result.current.pull?.leftSeq.every((k) => keys.has(k))).toBe(true);
      expect(keys.has(result.current.pull?.landing.speaker.key ?? "")).toBe(true);
    });
  });

  describe("locks", () => {
    const land = (result: { current: ReturnType<typeof useSpinMachine> }) => {
      act(() => result.current.spin());
      act(() => jest.advanceTimersByTime(TIMING.reveal));
    };

    it("a locked person stays, only the show changes, and the pull is shorter", () => {
      const { result } = machine();
      land(result);
      const person = result.current.pull?.landing.speaker.key;
      const firstShow = result.current.pull?.landing.show.key;
      act(() => result.current.setLock("speaker"));
      act(() => result.current.no());
      expect(result.current.pull?.held).toBe("speaker");
      expect(result.current.pull?.landing.speaker.key).toBe(person);
      expect(result.current.pull?.landing.show.key).not.toBe(firstShow);
      // The held person is landed from the first frame; only the show is still to come.
      expect(result.current.phase).toBe("leftLocked");
      const t = timelineFor("speaker");
      act(() => jest.advanceTimersByTime(t.rightLock));
      expect(result.current.phase).toBe("locked");
      act(() => jest.advanceTimersByTime(t.reveal - t.rightLock));
      expect(result.current.phase).toBe("reveal");
    });

    it("a locked show stays across several pulls while the people change", () => {
      const { result } = machine();
      land(result);
      const show = result.current.pull?.landing.show.key;
      act(() => result.current.setLock("show"));
      const people = new Set<string | undefined>([result.current.pull?.landing.speaker.key]);
      for (let i = 0; i < 3; i++) {
        act(() => result.current.no());
        act(() => jest.advanceTimersByTime(timelineFor("show").reveal));
        expect(result.current.phase).toBe("reveal");
        expect(result.current.pull?.landing.show.key).toBe(show);
        people.add(result.current.pull?.landing.speaker.key);
      }
      expect(people.size).toBe(4);
    });

    it("locking one side lets go of the other, and unlocking frees the pull again", () => {
      const { result } = machine();
      land(result);
      act(() => result.current.setLock("speaker"));
      act(() => result.current.setLock("show"));
      expect(result.current.lock).toBe("show");
      act(() => result.current.setLock(null));
      act(() => result.current.no());
      expect(result.current.pull?.held).toBeNull();
      expect(result.current.phase).toBe("spinning");
    });

    it("a lock means nothing before the first landing", () => {
      const { result } = machine();
      act(() => result.current.setLock("speaker"));
      act(() => result.current.spin());
      expect(result.current.pull?.held).toBeNull();
    });
  });

  it("reduced motion reaches the reveal in under a second", () => {
    const { result } = renderHook(() => useSpinMachine(landings, { rng: seededRng(11), reducedMotion: true }));
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(900));
    expect(result.current.phase).toBe("reveal");
  });

  it("never lands on a pairing the fan said no to again, nor on one they passed on in an earlier visit", () => {
    const earlier = new Set([landings[3].id]);
    const { result } = renderHook(() => useSpinMachine(landings, { rng: seededRng(11), pool: { speakers, shows }, avoid: earlier }));
    act(() => result.current.spin());
    act(() => jest.advanceTimersByTime(TIMING.reveal));
    const refused = result.current.pull?.landing.id as string;
    act(() => result.current.no());
    const seen: string[] = [];
    for (let i = 0; i < 30; i++) {
      act(() => jest.advanceTimersByTime(TIMING.reveal));
      seen.push(result.current.pull?.landing.id as string);
      // Back each one and escape with SPIN, so nothing else gets passed on.
      act(() => result.current.yes());
      act(() => result.current.spin());
    }
    expect(seen).not.toContain(refused);
    expect(seen).not.toContain(landings[3].id);
  });
});
