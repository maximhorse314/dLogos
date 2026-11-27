import {
  buildPodcastWelcome,
  buildSpeakerWelcome,
  PAGE_WELCOME_SEEN_KEY,
  pageWelcomeGate,
  type PageWelcomeGateInput,
  type PodcastWelcomeInput,
  type SpeakerWelcomeInput,
} from "../pageWelcomeLogic";
import { welcomeSeenKey, type WelcomeModel } from "../welcomeLogic";

const NOW = Date.parse("2026-09-28T12:00:00Z");

const gate = (over: Partial<PageWelcomeGateInput> = {}) =>
  pageWelcomeGate({
    query: {},
    hash: "",
    isAdmin: false,
    isInvolved: false,
    seenBefore: false,
    pendingFlow: false,
    ...over,
  });

describe("pageWelcomeGate", () => {
  it("opens on the first podcast or speaker page this browser opens", () => {
    expect(gate()).toBe("first_visit");
  });

  it("stays closed once this browser has seen the welcome on a page of the same kind", () => {
    expect(gate({ seenBefore: true })).toBeNull();
  });

  it("does not reopen for a shared or campaign link either (once per kind, Brian 2026-09-28)", () => {
    expect(gate({ seenBefore: true, query: { ref: "AB12" } })).toBeNull();
    expect(gate({ seenBefore: true, query: { utm_source: "x" } })).toBeNull();
  });

  it("never opens for an admin or for someone who already follows the page", () => {
    expect(gate({ isAdmin: true })).toBeNull();
    expect(gate({ isInvolved: true })).toBeNull();
  });

  it("steps aside for links that already open something", () => {
    for (const k of ["engage", "f", "from", "auth", "boostpreview", "pledge"]) {
      expect(gate({ query: { [k]: "x" } })).toBeNull();
    }
    expect(gate({ hash: "#nominations" })).toBeNull();
    expect(gate({ pendingFlow: true })).toBeNull();
  });

  it("can be forced for review in either design, even when seen or followed", () => {
    for (const welcome of ["1", "true", "2", "mascot"]) {
      expect(gate({ query: { welcome }, seenBefore: true, isInvolved: true })).toBe("forced");
    }
    expect(gate({ query: { welcome: "0" }, seenBefore: true })).toBeNull();
  });

  it("keeps one seen key per kind, apart from every nomination's own key", () => {
    expect(PAGE_WELCOME_SEEN_KEY.podcast).not.toBe(PAGE_WELCOME_SEEN_KEY.speaker);
    const nominationKey = welcomeSeenKey("pod-1", "saylor");
    for (const key of Object.values(PAGE_WELCOME_SEEN_KEY)) {
      expect(nominationKey.startsWith(key)).toBe(false);
    }
  });
});

/** The house register (docs/german-copy.md) and the one-line act rule every welcome keeps. */
function expectHouseRegister(m: WelcomeModel) {
  for (const line of [m.sub, m.mascotLine, m.openLabel, ...m.acts.flatMap((a) => [a.title, a.why])]) {
    expect(line).not.toMatch(/[!—–]/);
  }
  for (const a of m.acts) {
    const words = a.why.split(/\s+/).filter(Boolean);
    expect(words.length).toBeGreaterThanOrEqual(6);
    expect(words.length).toBeLessThanOrEqual(8);
    expect(a.why.match(/[.!?]/g)).toEqual(["."]);
    expect(a.why.length).toBeLessThanOrEqual(35);
  }
}

const pod: PodcastWelcomeInput = {
  podcastName: "The Joe Rogan Experience",
  voteCount: 1234,
  guestCount: 56,
  askedCount: 9,
  askAvailable: true,
  boardAvailable: true,
  activities: [],
  nowMs: NOW,
};

describe("buildPodcastWelcome", () => {
  it("frames a busy show with its real numbers and asks for a guest", () => {
    const m = buildPodcastWelcome(pod);
    expect(m.stage).toBe("active");
    expect(m.heat).toBe("trending");
    expect(m.inviterLine).toBeNull();
    expect(m.stats.map((s) => [s.key, s.value])).toEqual([
      ["votes", 1234],
      ["guests", 56],
      ["asked", 9],
    ]);
    expect(m.goalPct).toBe(0);
    expect(m.sub).toBe("1,234 votes on 56 guests so far. Add your vote, or nominate someone new.");
    expect(m.acts.map((a) => a.id)).toEqual(["nominate", "board", "ask", "share"]);
    expect(m.acts.map((a) => a.title)).toEqual(["Nominate a guest", "Vote on the board", "Ask a thoughtful question", "Bring others in"]);
    expect(m.mascotLine).toBe("1,234 votes on 56 guests so far. Add yours.");
    expectHouseRegister(m);
  });

  it("makes a show nobody has nominated for an invitation, without a zero anywhere", () => {
    const m = buildPodcastWelcome({ ...pod, voteCount: 0, guestCount: 0, askedCount: 0 });
    expect(m.stage).toBe("empty");
    expect(m.heat).toBeNull();
    expect(m.openLabel).toBe("Taking nominations");
    expect(m.stats).toEqual([]);
    expect(m.sub).toBe("Nobody has nominated a guest yet. Yours would be the first.");
    // No board to vote on yet.
    expect(m.acts.map((a) => a.id)).toEqual(["nominate", "ask", "share"]);
    expect(m.mascotLine).toBe("No guest yet. Name the first one.");
    expectHouseRegister(m);
  });

  it("badges a young show Rising and counts its first guests", () => {
    const m = buildPodcastWelcome({ ...pod, voteCount: 3, guestCount: 1, askedCount: 0 });
    expect(m.heat).toBe("rising");
    expect(m.sub).toBe("3 votes on 1 guest so far. Add your vote, or nominate someone new.");
    expect(m.stats.map((s) => s.key)).toEqual(["votes", "guests"]);
    expect(m.mascotLine).toBe("3 votes on 1 guest so far. Add yours.");
  });

  it("does not state a count it was not given", () => {
    const noGuests = buildPodcastWelcome({ ...pod, guestCount: null, askedCount: null });
    expect(noGuests.stats.map((s) => s.key)).toEqual(["votes"]);
    expect(noGuests.sub).toBe("1,234 votes so far. Add your vote, or nominate someone new.");
    expect(noGuests.mascotLine).toBe("1,234 votes so far. Add yours.");

    const nothing = buildPodcastWelcome({ ...pod, voteCount: null, guestCount: null, askedCount: null });
    expect(nothing.stats).toEqual([]);
    expect(nothing.heat).toBeNull();
    expect(nothing.sub).toBe("Vote for a guest, or nominate someone new.");
    expect(nothing.sub).not.toMatch(/Nobody/);
    expect(nothing.mascotLine).toBe("Name the guest you want to hear.");
    expectHouseRegister(nothing);
  });

  it("drops the acts whose section the page does not show", () => {
    const m = buildPodcastWelcome({ ...pod, askAvailable: false, boardAvailable: false });
    expect(m.acts.map((a) => a.id)).toEqual(["nominate", "share"]);
    expect(m.stats.map((s) => s.key)).toEqual(["votes", "guests"]);
  });
});

const spk: SpeakerWelcomeInput = {
  speakerName: "Michael Saylor",
  speakerFirstName: "Michael",
  voteCount: 1049,
  showCount: 12,
  fanCount: 800,
  askAvailable: true,
  boardAvailable: true,
  activities: [],
  nowMs: NOW,
};

describe("buildSpeakerWelcome", () => {
  it("frames a sought-after speaker with the votes, the shows and the people behind them", () => {
    const m = buildSpeakerWelcome(spk);
    expect(m.stage).toBe("active");
    expect(m.heat).toBe("trending");
    expect(m.stats.map((s) => [s.key, s.value])).toEqual([
      ["votes", 1049],
      ["shows", 12],
      ["fans", 800],
    ]);
    expect(m.sub).toBe("Fans have cast 1,049 votes to get Michael on 12 shows. Add yours, or pick a new show.");
    expect(m.acts.map((a) => a.id)).toEqual(["vote", "board", "ask", "share"]);
    expect(m.acts.map((a) => a.title)).toEqual(["Vote for Michael", "Back a show in the race", "Ask a thoughtful question", "Bring others in"]);
    // People, not votes: one fan can vote for the same speaker on several shows.
    expect(m.mascotLine).toBe("800 people want Michael on a show. Make it 801.");
    expectHouseRegister(m);
  });

  it("makes a speaker nobody has nominated an invitation, without a zero anywhere", () => {
    const m = buildSpeakerWelcome({ ...spk, voteCount: 0, showCount: 0, fanCount: 0 });
    expect(m.stage).toBe("empty");
    expect(m.heat).toBeNull();
    expect(m.openLabel).toBe("Open to nominations");
    expect(m.stats).toEqual([]);
    expect(m.sub).toBe("Nobody has nominated Michael for a show yet. Yours would be the first.");
    expect(m.acts.map((a) => a.id)).toEqual(["vote", "ask", "share"]);
    expect(m.mascotLine).toBe("Nobody has asked for Michael yet. Be the first.");
    expectHouseRegister(m);
  });

  it("gets the singulars right for a first supporter", () => {
    const m = buildSpeakerWelcome({ ...spk, voteCount: 1, showCount: 1, fanCount: 1 });
    expect(m.heat).toBe("rising");
    expect(m.sub).toBe("Fans have cast 1 vote to get Michael on 1 show. Add yours, or pick a new show.");
    expect(m.mascotLine).toBe("1 person wants Michael on a show. Make it 2.");
  });

  it("does not state a count it was not given", () => {
    const noShows = buildSpeakerWelcome({ ...spk, showCount: null, fanCount: null });
    expect(noShows.stats.map((s) => s.key)).toEqual(["votes"]);
    expect(noShows.sub).toBe("Fans have cast 1,049 votes for Michael. Add yours, or pick a new show.");
    expect(noShows.mascotLine).toBe("1,049 votes so far for Michael. Add yours.");

    const nothing = buildSpeakerWelcome({ ...spk, voteCount: null, showCount: null, fanCount: null });
    expect(nothing.stats).toEqual([]);
    expect(nothing.sub).toBe("Vote to get Michael on the shows you want.");
    expect(nothing.mascotLine).toBe("Pick a show for Michael.");
    expectHouseRegister(nothing);
  });

  it("uses the full name when there is no first name", () => {
    const m = buildSpeakerWelcome({ ...spk, speakerFirstName: "" });
    expect(m.acts[0].title).toBe("Vote for Michael Saylor");
  });

  it("drops the acts whose section the page does not show", () => {
    const m = buildSpeakerWelcome({ ...spk, askAvailable: false, boardAvailable: false });
    expect(m.acts.map((a) => a.id)).toEqual(["vote", "share"]);
  });
});
