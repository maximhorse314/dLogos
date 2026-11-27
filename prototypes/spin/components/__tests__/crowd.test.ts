import { clipClock, crowdFor, roomName } from "../crowd";
import { spinCards, spinShows, spinSpeakers } from "../data";
import { resolveLandings, unchartedLanding } from "../spinLogic";

const landings = resolveLandings(spinSpeakers, spinShows, spinCards);
const jackpot = landings.find((l) => l.card.verdict === "jackpot");
const fresh = landings.find((l) => l.card.verdict !== "jackpot");
if (!jackpot || !fresh) throw new Error("fixture pool is missing a jackpot or a fresh landing");

describe("crowdFor", () => {
  it("uses the REAL production count on a jackpot and says a fresh pairing's count is staged", () => {
    const j = crowdFor(jackpot);
    expect(j.count).toBe(jackpot.card.existing?.votes);
    expect(j.sampleCount).toBe(false);
    const f = crowdFor(fresh);
    expect(f.sampleCount).toBe(true);
    expect(f.count).toBeGreaterThan(0);
    expect(f.count).toBeLessThan(60);
  });

  it("gives every landing a full room: faces, a wall of comments, a strip of videos", () => {
    for (const landing of landings) {
      const c = crowdFor(landing);
      expect(c.faces).toHaveLength(5);
      expect(c.comments.length).toBeGreaterThanOrEqual(8);
      expect(c.videos.length).toBeGreaterThanOrEqual(4);
      expect(new Set(c.comments.map((x) => x.text)).size).toBe(c.comments.length);
      expect(new Set(c.faces.map((x) => x.id)).size).toBe(5);
    }
  });

  it("is the same room every time for the same landing, and a different one for another", () => {
    expect(crowdFor(fresh)).toEqual(crowdFor(fresh));
    const other = landings.find((l) => l.id !== fresh.id && l.card.verdict !== "jackpot");
    expect(other && crowdFor(other).comments.map((c) => c.text)).not.toEqual(crowdFor(fresh).comments.map((c) => c.text));
  });

  it("fills every slot: no template braces ever reach the screen", () => {
    for (const landing of landings) {
      const c = crowdFor(landing);
      const all = [...c.comments.map((x) => x.text), ...c.videos.map((x) => x.hook)].join(" ");
      expect(all).not.toMatch(/[{}]/);
    }
  });

  it("stays in register even in a fan's mouth, and never names a real fan", () => {
    const realPeople = new Set([...spinSpeakers.map((s) => s.name)]);
    for (const landing of landings) {
      const c = crowdFor(landing);
      for (const { text, fan } of c.comments) {
        expect(text).not.toMatch(/[!—–]/);
        expect(realPeople.has(fan.name)).toBe(false);
        // Fictional fans are a first name and an initial, never a full name.
        expect(fan.name).toMatch(/^\S+ [A-Z]\.$/);
      }
    }
  });

  it("works for a pairing the machine made up on the spot", () => {
    const c = crowdFor(unchartedLanding(spinSpeakers[0], spinShows[3]));
    expect(c.sampleCount).toBe(true);
    expect(c.comments.length).toBeGreaterThanOrEqual(8);
  });
});

describe("roomName", () => {
  it("is the host when there is one clear host, and the show otherwise", () => {
    const solo = landings.find((l) => l.show.key === "lex-fridman");
    const panel = landings.find((l) => l.show.key === "all-in");
    expect(solo && roomName(solo)).toBe(solo?.show.host);
    expect(panel && roomName(panel)).toBe(panel?.show.name);
  });
});

describe("clipClock", () => {
  it("prints a clip length as m:ss", () => {
    expect(clipClock(7)).toBe("0:07");
    expect(clipClock(42)).toBe("0:42");
  });
});
