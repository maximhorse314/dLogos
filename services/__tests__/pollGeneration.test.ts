import {
  emptyOpenSubjects,
  mixCandidates,
  podcastIdentity,
  profileIdentity,
  type PollCandidate,
  type PollSubjectType,
} from "@/services/polls";

/**
 * The first live run wrote six polls about four subjects: Michael Saylor and
 * Elon Musk each got one keyed to their nomination AND one keyed to their
 * profile. The per-column unique indexes cannot catch that — to the database
 * those are different columns; to a reader they are the same person.
 */

function candidate(over: Partial<PollCandidate> & { identity: string }): PollCandidate {
  return {
    subjectType: "speaker",
    subjectId: "s1",
    name: "Someone",
    context: "",
    momentum: 1,
    categories: [],
    ...over,
  };
}

const EVEN: Record<PollSubjectType, number> = { nomination: 1, speaker: 1, podcast: 1 };

describe("candidate identity", () => {
  it("gives a person the same key whichever column would carry them", () => {
    // The nomination pool keys on the NOMINEE, not on the metadata row, which is
    // what lets the speaker pool recognise them.
    expect(profileIdentity("prof-1")).toBe(profileIdentity("prof-1"));
    expect(profileIdentity("prof-1")).not.toBe(podcastIdentity("prof-1"));
  });
});

describe("mixCandidates", () => {
  it("never picks the same person twice in one run", () => {
    const saylor = profileIdentity("saylor");
    const out = mixCandidates(
      {
        nomination: [candidate({ identity: saylor, subjectType: "nomination", name: "Michael Saylor" })],
        speaker: [candidate({ identity: saylor, name: "Michael Saylor" })],
        podcast: [candidate({ identity: podcastIdentity("jre"), subjectType: "podcast", name: "JRE" })],
      },
      EVEN,
      6,
    );
    expect(out.map((c) => c.name)).toEqual(["Michael Saylor", "JRE"]);
    expect(new Set(out.map((c) => c.identity)).size).toBe(out.length);
  });

  it("keeps the first pool to reach the person and drops the later duplicate", () => {
    const musk = profileIdentity("musk");
    const out = mixCandidates(
      {
        nomination: [candidate({ identity: musk, subjectType: "nomination" })],
        speaker: [candidate({ identity: musk, subjectType: "speaker" })],
        podcast: [],
      },
      EVEN,
      4,
    );
    expect(out).toHaveLength(1);
    expect(out[0].subjectType).toBe("nomination");
  });

  it("a duplicate does not eat the slot: the run still fills up", () => {
    const dupe = profileIdentity("dupe");
    const out = mixCandidates(
      {
        nomination: [
          candidate({ identity: dupe, subjectType: "nomination" }),
          candidate({ identity: profileIdentity("a"), subjectType: "nomination", name: "A" }),
          candidate({ identity: profileIdentity("b"), subjectType: "nomination", name: "B" }),
        ],
        speaker: [candidate({ identity: dupe })],
        podcast: [],
      },
      EVEN,
      3,
    );
    expect(out.map((c) => c.name)).toEqual(["Someone", "A", "B"]);
  });

  it("still round-robins across the pools and honours the total", () => {
    const out = mixCandidates(
      {
        nomination: [1, 2, 3].map((n) => candidate({ identity: `profile:n${n}`, subjectType: "nomination" })),
        speaker: [1, 2, 3].map((n) => candidate({ identity: `profile:s${n}` })),
        podcast: [1, 2, 3].map((n) => candidate({ identity: `podcast:p${n}`, subjectType: "podcast" })),
      },
      EVEN,
      4,
    );
    expect(out).toHaveLength(4);
    expect(out.map((c) => c.subjectType)).toEqual(["nomination", "speaker", "podcast", "nomination"]);
  });

  it("an empty index means nothing is filtered", () => {
    const idx = emptyOpenSubjects();
    expect(idx.identities.size).toBe(0);
    expect(idx.byShow.size).toBe(0);
  });
});
