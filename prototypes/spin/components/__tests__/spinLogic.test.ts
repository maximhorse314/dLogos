import {
  CHEERS,
  JACKPOT_EVERY,
  PROVEN_JACKPOT_VOTES,
  NO_LABELS,
  SPIN_HYPE,
  SUBMIT_LABELS,
  TIMING,
  UNCHARTED_COPY,
  YES_LABELS,
  ctaLabels,
  flickerSchedule,
  pickFiltered,
  pickLocked,
  pickNext,
  reelSequence,
  resolveLandingId,
  resolveLandings,
  seededRng,
  timelineFor,
  withoutPassed,
  yesLine,
  HOME_SUBS,
  HOME_TITLES,
} from "../spinLogic";
import type { SpinCard, SpinShow, SpinSpeaker, Verdict } from "../types";

const speakers: SpinSpeaker[] = ["a", "b", "c", "d", "e", "f"].map((k) => ({
  key: k,
  name: `Speaker ${k}`,
  tagline: "t",
  imageUrl: `https://img/${k}.jpg`,
  dlogosSlug: null,
}));
const shows: SpinShow[] = ["p", "q", "r", "s"].map((k) => ({
  key: k,
  name: `Show ${k}`,
  host: "h",
  imageUrl: `https://img/${k}.jpg`,
  dlogosId: null,
  dlogosSlug: null,
}));

const card = (speakerKey: string, showKey: string, verdict: Verdict, votes?: number): SpinCard => ({
  speakerKey,
  showKey,
  verdict,
  headline: "H.",
  line: "One sentence.",
  sources: [],
  existing: votes === undefined ? null : { votes, href: `/x/${speakerKey}` },
});

const cards: SpinCard[] = [
  card("a", "p", "hilarious"),
  card("b", "q", "absurd"),
  card("c", "r", "timely"),
  card("d", "s", "great_pick"),
  card("e", "p", "hilarious"),
  card("f", "q", "absurd"),
  card("a", "r", "timely"),
  card("b", "s", "great_pick"),
  card("c", "p", "jackpot", 1186),
  card("d", "q", "jackpot", 333),
];
const landings = resolveLandings(speakers, shows, cards);

describe("resolveLandings", () => {
  it("joins each card to its two sides", () => {
    expect(landings).toHaveLength(10);
    expect(landings[0]).toMatchObject({ id: "a--p", speaker: { name: "Speaker a" }, show: { name: "Show p" } });
  });

  it("drops a card whose side is missing rather than rendering a hole", () => {
    expect(resolveLandings(speakers, shows, [card("zz", "p", "absurd"), card("a", "p", "absurd")])).toHaveLength(1);
  });
});

describe("resolveLandingId (resuming a vote after an X or Google sign-in)", () => {
  it("finds the authored card, and rebuilds any other known pairing as Uncharted", () => {
    expect(resolveLandingId("a--p", landings, speakers, shows)).toBe(landings[0]);
    const off = resolveLandingId("a--q", landings, speakers, shows);
    expect(landings.some((l) => l.id === "a--q")).toBe(false);
    expect(off?.card.verdict).toBe("uncharted");
    expect(off).toMatchObject({ id: "a--q", speaker: { key: "a" }, show: { key: "q" } });
  });

  it("knows nobody it was not given, and reads a malformed id as nothing", () => {
    expect(resolveLandingId("zz--p", landings, speakers, shows)).toBeNull();
    expect(resolveLandingId("a-p", landings, speakers, shows)).toBeNull();
  });
});

describe("pickNext", () => {
  function run(pulls: number, seed: number): string[] {
    const rng = seededRng(seed);
    const history: string[] = [];
    for (let i = 0; i < pulls; i++) {
      const next = pickNext(landings, history, rng);
      if (!next) throw new Error("no landing");
      history.push(next.id);
    }
    return history;
  }
  const verdictOf = (id: string) => landings.find((l) => l.id === id)?.card.verdict;

  it("never repeats a landing inside the window", () => {
    for (const seed of [1, 7, 42, 99]) {
      const history = run(60, seed);
      const window = landings.length - 1;
      history.forEach((id, i) => {
        expect(history.slice(Math.max(0, i - window), i)).not.toContain(id);
      });
    }
  });

  it("pays a jackpot at least every fifth pull and never back to back", () => {
    for (const seed of [1, 7, 42, 99]) {
      const verdicts = run(60, seed).map(verdictOf);
      let since = 0;
      verdicts.forEach((v, i) => {
        if (v === "jackpot") {
          expect(verdicts[i - 1]).not.toBe("jackpot");
          since = 0;
        } else {
          since++;
          expect(since).toBeLessThan(JACKPOT_EVERY);
        }
      });
    }
  });

  it("never opens on a jackpot", () => {
    for (let seed = 0; seed < 25; seed++) {
      expect(verdictOf(run(1, seed)[0])).not.toBe("jackpot");
    }
  });

  it("changes the verdict from pull to pull when the pool allows", () => {
    const verdicts = run(40, 3).map(verdictOf);
    verdicts.forEach((v, i) => {
      if (i > 0 && v !== "jackpot") expect(v).not.toBe(verdicts[i - 1]);
    });
  });

  it("returns null for an empty pool and still works with one card", () => {
    expect(pickNext([], [], seededRng(1))).toBeNull();
    const one = resolveLandings(speakers, shows, [card("a", "p", "absurd")]);
    expect(pickNext(one, ["a--p"], seededRng(1))?.id).toBe("a--p");
  });
});

describe("pickLocked", () => {
  const pool = { speakers, shows };
  const current = landings[0]; // a--p

  it("keeps the person and lands their other authored cards before anything else", () => {
    const next = pickLocked(landings, pool, current, "speaker", [current.id], seededRng(2));
    expect(next.speaker.key).toBe("a");
    expect(next.id).toBe("a--r"); // the only other authored card for a
    expect(next.card.verdict).toBe("timely");
  });

  it("keeps the show when the show is locked", () => {
    for (let seed = 0; seed < 10; seed++) {
      const next = pickLocked(landings, pool, current, "show", [current.id], seededRng(seed));
      expect(next.show.key).toBe("p");
      expect(next.id).not.toBe(current.id);
    }
  });

  it("once the authored cards are seen, pairs the locked side with everyone else and says it has no card", () => {
    const history = ["a--p", "a--r"];
    const seenShows = new Set<string>();
    for (let i = 0; i < 2; i++) {
      const next = pickLocked(landings, pool, landings.find((l) => l.id === history[history.length - 1]) ?? current, "speaker", history, seededRng(i + 3));
      expect(next.speaker.key).toBe("a");
      expect(history).not.toContain(next.id);
      expect(next.card.verdict).toBe("uncharted");
      expect(next.card.headline).toBe(UNCHARTED_COPY.headline);
      expect(next.card.sources).toEqual([]);
      expect(next.card.existing).toBeNull();
      seenShows.add(next.show.key);
      history.push(next.id);
    }
    expect(seenShows.size).toBe(2); // q and s, the two shows a has no card with
  });

  it("an uncharted card makes no claim about the pairing itself", () => {
    expect(`${UNCHARTED_COPY.headline} ${UNCHARTED_COPY.line}`).not.toMatch(/nobody|no one|never|first ever|[!—–]/i);
  });
});

describe("timelineFor", () => {
  it("is the full two-landing pull with nothing locked", () => {
    expect(timelineFor(null)).toEqual({ leftLock: TIMING.leftLock, rightLock: TIMING.rightLock, stamp: TIMING.stamp, reveal: TIMING.reveal });
  });

  it("is shorter with a side locked, and the held side has no beat of its own", () => {
    const person = timelineFor("speaker");
    const show = timelineFor("show");
    expect(person.leftLock).toBe(0);
    expect(person.reveal).toBeLessThan(TIMING.reveal);
    expect(show.rightLock).toBe(show.leftLock);
    expect(show.reveal).toBeLessThan(TIMING.reveal);
    for (const t of [person, show]) {
      expect(t.stamp).toBeGreaterThan(Math.max(t.leftLock, t.rightLock));
      expect(t.reveal).toBeGreaterThan(t.stamp);
    }
  });
});

describe("flickerSchedule", () => {
  it("sums to exactly the lock time so the reel lands on the clock", () => {
    for (const total of [TIMING.leftLock, 1200, 2000]) {
      expect(flickerSchedule(total).reduce((a, b) => a + b, 0)).toBe(total);
    }
  });

  it("eases out: the last five cuts slow down one after another", () => {
    const tail = flickerSchedule(TIMING.leftLock).slice(-5);
    tail.forEach((ms, i) => {
      if (i > 0) expect(ms).toBeGreaterThan(tail[i - 1]);
    });
  });
});

describe("reelSequence", () => {
  const keys = speakers.map((s) => s.key);

  it("ends on the target and never shows the same key twice in a row", () => {
    const seq = reelSequence(keys, "c", 30, seededRng(5));
    expect(seq).toHaveLength(30);
    expect(seq[seq.length - 1]).toBe("c");
    seq.forEach((k, i) => {
      if (i > 0) expect(k).not.toBe(seq[i - 1]);
    });
  });

  it("the target does not appear before it lands", () => {
    const seq = reelSequence(keys, "c", 30, seededRng(9));
    expect(seq.slice(0, -1)).not.toContain("c");
  });
});

describe("ctaLabels", () => {
  it("is stable for a landing and always from the lists", () => {
    const first = ctaLabels("a--p");
    expect(ctaLabels("a--p")).toEqual(first);
    expect(YES_LABELS).toContain(first.yes);
    expect(NO_LABELS).toContain(first.no);
    expect(SUBMIT_LABELS).toContain(first.submit);
    expect(CHEERS).toContain(first.cheer);
  });

  it("rotates the submit label and the cheer across landings too", () => {
    expect(new Set(landings.map((l) => ctaLabels(l.id).submit)).size).toBeGreaterThan(1);
    expect(new Set(landings.map((l) => ctaLabels(l.id).cheer)).size).toBeGreaterThan(1);
  });

  it("varies across landings", () => {
    const yes = new Set(landings.map((l) => ctaLabels(l.id).yes));
    expect(yes.size).toBeGreaterThan(1);
  });
});

describe("yesLine", () => {
  it("counts you in after everyone the room just showed", () => {
    expect(yesLine(1186)).toBe("You are vote #1,187.");
    expect(yesLine(24)).toBe("You are vote #25.");
  });

  it("hands an empty room to whoever said yes first", () => {
    expect(yesLine(0)).toBe("You started this one.");
  });
});

describe("copy register", () => {
  it("no exclamation marks or em dashes in any machine copy, except the one LFG! is allowed", () => {
    const all = [...YES_LABELS, ...NO_LABELS, ...SUBMIT_LABELS, ...CHEERS, ...SPIN_HYPE, ...HOME_TITLES, ...HOME_SUBS];
    expect(HOME_TITLES[0]).toBe("Who should talk to who?");
    // Big type: a title that runs long would wrap to three lines on a phone.
    for (const title of HOME_TITLES) expect(title.length).toBeLessThanOrEqual(24);
    expect(all.join(" ")).not.toMatch(/[—–]/);
    expect(all.filter((label) => label.includes("!"))).toEqual(["LFG!", "LFG!", "LFG!"]);
    expect(NO_LABELS).toContain("Skip");
    expect(NO_LABELS).not.toContain("Next");
  });
});

describe("a pairing passed on never comes back", () => {
  const speakers = ["a", "b", "c"].map((k) => ({ key: k, name: k, tagline: "", imageUrl: `https://img.test/${k}.jpg`, dlogosSlug: k }));
  const shows = ["x", "y"].map((k) => ({ key: k, name: k, host: "", imageUrl: `https://img.test/${k}.jpg`, dlogosId: null, dlogosSlug: null }));
  const card = (speakerKey: string, showKey: string) => ({ speakerKey, showKey, verdict: "great_pick" as const, headline: "h.", line: "l.", sources: [], existing: null });
  const landings = resolveLandings(speakers, shows, [card("a", "x"), card("b", "x"), card("c", "y")]);
  const passed = new Set(["a--x"]);

  it("is never picked again, however long the session, by a plain, a filtered or a locked pull", () => {
    const rng = seededRng(4);
    const history: string[] = [];
    for (let i = 0; i < 200; i++) {
      const plain = pickNext(landings, history, rng, undefined, passed);
      expect(plain?.id).not.toBe("a--x");
      history.push(plain?.id ?? "");
      expect(pickFiltered(landings, { speakers, shows }, history, rng, undefined, passed)?.id).not.toBe("a--x");
      // Holding show x: the machine pairs x with others, and never with a again.
      expect(pickLocked(landings, { speakers, shows }, landings[1], "show", history, rng, undefined, passed).id).not.toBe("a--x");
    }
  });

  it("still pulls when the fan has passed on everything", () => {
    const all = new Set(landings.map((l) => l.id));
    expect(pickNext(landings, [], seededRng(1), undefined, all)).not.toBeNull();
    expect(withoutPassed(landings, all)).toHaveLength(landings.length);
  });
});

describe("pickNext — which jackpot the slot pays", () => {
  // Real nominations in the pool run from a couple of votes upward. These three stand for that
  // spread: one room the whole site has heard of, two nobody has joined yet.
  const mixedCards: SpinCard[] = [
    card("a", "p", "hilarious"),
    card("b", "q", "absurd"),
    card("c", "r", "timely"),
    card("d", "s", "great_pick"),
    card("e", "p", "hilarious"),
    card("f", "q", "absurd"),
    card("a", "r", "timely"),
    card("b", "s", "great_pick"),
    card("c", "p", "jackpot", PROVEN_JACKPOT_VOTES * 3),
    card("d", "q", "jackpot", 3),
    card("e", "r", "jackpot", 8),
  ];
  const mixed = resolveLandings(speakers, shows, mixedCards);
  const provenId = "c--p";

  const pull = (pulls: number, seed: number) => {
    const rng = seededRng(seed);
    const history: string[] = [];
    for (let i = 0; i < pulls; i++) {
      const next = pickNext(mixed, history, rng);
      if (!next) throw new Error("no landing");
      history.push(next.id);
    }
    return history;
  };
  const jackpotsIn = (history: string[]) =>
    history.filter((id) => mixed.find((l) => l.id === id)?.card.verdict === "jackpot");

  it("leads with a nomination people have actually voted for", () => {
    for (const seed of [1, 7, 42, 99]) {
      expect(jackpotsIn(pull(12, seed))[0]).toBe(provenId);
    }
  });

  it("still pays the smaller rooms once the proven one is inside the no-repeat window", () => {
    const small = jackpotsIn(pull(80, 7)).filter((id) => id !== provenId);
    expect(small.length).toBeGreaterThan(0);
  });
});
