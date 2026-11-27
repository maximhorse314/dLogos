import {
  savePendingFlow,
  peekPendingFlow,
  clearPendingFlow,
  recordMatchesPair,
} from "../pendingFlow";
import type { LiveShow, LiveSpeaker } from "../liveData";

/**
 * The OAuth survival kit. What matters: the record round-trips, expires, and
 * SURVIVES a remount before the vote it protects has actually committed — a
 * remount that finds nothing is a fan who loses their pair and their comment
 * for no reason they caused. It is cleared only by an explicit
 * `clearPendingFlow()` call, which the flow makes on a successful commit,
 * never on a read.
 */
describe("pendingFlow", () => {
  const speaker: LiveSpeaker = {
    key: "michael-saylor",
    slug: "michael-saylor",
    handle: "saylor",
    name: "Michael Saylor",
    shortName: "Michael",
    imageUrl: "/api/v2/image-proxy?url=x",
    openCount: 3,
    totalVotes: 1032,
  };
  const show: LiveShow = {
    key: "jre",
    slug: "jre",
    id: "pod-1",
    name: "The Joe Rogan Experience",
    imageUrl: "/api/v2/image-proxy?url=y",
    totals: { nominations: 218, votes: 8494 },
    domains: [],
  };

  beforeEach(() => localStorage.clear());

  it("round-trips the pair and the comment, and books the return trip", () => {
    savePendingFlow(speaker, show, "Ask about energy.");
    // The OAuth callbacks read this generic slot; without it they land on "/".
    expect(localStorage.getItem("returnTo")).toContain("/");
    const record = peekPendingFlow()!;
    expect(record.speaker.key).toBe("michael-saylor");
    expect(record.show.slug).toBe("jre");
    expect(record.show.id).toBe("pod-1");
    expect(record.comment).toBe("Ask about energy.");
  });

  /*
   * THE REGRESSION THIS SUITE EXISTS FOR. A remount between "the record was
   * read" and "the vote committed" — a slow network, an unrelated component
   * tripping an error boundary, a transient double-mount, anything — used to
   * find nothing, because the old `takePendingFlow()` cleared the record the
   * instant it was first read. Peeking must be repeatable: it is what lets a
   * second mount recover exactly where the first one left off.
   */
  it("survives being read more than once — a remount before commit must not lose it", () => {
    savePendingFlow(speaker, show, "Ask about energy.");
    const first = peekPendingFlow();
    const second = peekPendingFlow();
    const third = peekPendingFlow();
    expect(first).not.toBeNull();
    expect(second).not.toBeNull();
    expect(third).not.toBeNull();
    expect(second?.comment).toBe("Ask about energy.");
    expect(third?.comment).toBe("Ask about energy.");
  });

  it("is removed only by an explicit clear, never by a read", () => {
    savePendingFlow(speaker, show, "");
    expect(peekPendingFlow()).not.toBeNull();
    expect(peekPendingFlow()).not.toBeNull();
    clearPendingFlow();
    expect(peekPendingFlow()).toBeNull();
  });

  it("clearing when nothing is stored is a harmless no-op", () => {
    expect(() => clearPendingFlow()).not.toThrow();
    expect(peekPendingFlow()).toBeNull();
  });

  it("refuses a stale record rather than re-casting an abandoned vote", () => {
    savePendingFlow(speaker, show, "old");
    const raw = JSON.parse(localStorage.getItem("dlogos_pending_nominate_flow")!);
    raw.savedAt = Date.now() - 11 * 60 * 1000;
    localStorage.setItem("dlogos_pending_nominate_flow", JSON.stringify(raw));
    expect(peekPendingFlow()).toBeNull();
  });

  it("refuses garbage rather than throwing", () => {
    localStorage.setItem("dlogos_pending_nominate_flow", "{not json");
    expect(peekPendingFlow()).toBeNull();
  });

  /*
   * THE RECORD NAMES ITS OWN DOOR (2026-08-18).
   *
   * It re-arms a VOTE commit, so which entry saved it decides who may spend it. A
   * card's quick vote and the full journey both write votes and both may; a voice or
   * rally entry attaches words to a vote that already exists, and replaying a saved
   * comment through one of those would turn it into a fresh vote nobody asked for.
   */
  it("records the entry that saved it, defaulting to the full journey", () => {
    savePendingFlow(speaker, show, "why");
    expect(peekPendingFlow()!.entry).toBe("nominate");

    savePendingFlow(speaker, show, "why", "quick");
    expect(peekPendingFlow()!.entry).toBe("quick");
  });

  it("reads a record written before the field existed as the full journey", () => {
    savePendingFlow(speaker, show, "why");
    const raw = JSON.parse(localStorage.getItem("dlogos_pending_nominate_flow")!);
    delete raw.entry;
    localStorage.setItem("dlogos_pending_nominate_flow", JSON.stringify(raw));
    expect(peekPendingFlow()!.entry).toBe("nominate");
  });

  /*
   * A kind this build does not know is DROPPED rather than guessed at — and dropped
   * the way the sibling malformed-record branches drop theirs, by removing the key,
   * so it cannot keep answering null until it expires. The kind decides whether a
   * vote gets written, so the safe answer to "what is this" is nothing at all.
   */
  it("refuses a record whose entry kind it does not recognise", () => {
    savePendingFlow(speaker, show, "why");
    const raw = JSON.parse(localStorage.getItem("dlogos_pending_nominate_flow")!);
    raw.entry = "voice";
    localStorage.setItem("dlogos_pending_nominate_flow", JSON.stringify(raw));
    expect(peekPendingFlow()).toBeNull();
    expect(localStorage.getItem("dlogos_pending_nominate_flow")).toBeNull();
  });

  /*
   * A quick record survives being LOOKED at, exactly as a journey record does: the
   * restore has to read the entry kind and the pair before deciding the record is
   * its to spend, and a read that consumed would delete the shortcut the fan is
   * owed the moment they reach the door it was written for.
   */
  it("keeps a quick record readable until the vote it describes commits", () => {
    savePendingFlow(speaker, show, "why", "quick");
    expect(peekPendingFlow()!.entry).toBe("quick");
    expect(peekPendingFlow()!.comment).toBe("why");
    clearPendingFlow();
    expect(peekPendingFlow()).toBeNull();
  });

  /*
   * The locked-pair guard. A quick entry's pair IS its subject, so pouring a record
   * saved for another pairing into it would show pairing A in a dialog opened for
   * pairing B and then cast a vote for A.
   */
  it("matches a record against the pair a locked entry opened with", () => {
    savePendingFlow(speaker, show, "why", "quick");
    const record = peekPendingFlow()!;
    expect(recordMatchesPair(record, speaker, show)).toBe(true);
    expect(recordMatchesPair(record, { ...speaker, key: "someone-else" }, show)).toBe(false);
    expect(recordMatchesPair(record, speaker, { ...show, slug: "another-show" })).toBe(false);
    expect(recordMatchesPair(record, null, show)).toBe(false);
    expect(recordMatchesPair(record, speaker, null)).toBe(false);
  });
});
