/**
 * ENTITY CORRECTNESS: a family appears under the entity its name claims.
 *
 * Ankit's explicit ask for the v3 set was that a share template sits under the
 * right entity in the admin hub — a speaker family only on speaker pages, a
 * podcast family only on podcast pages, a nomination family only on nomination
 * pages. The register expresses that in THREE places that must agree:
 *
 *   1. the kind's own PREFIX (`speaker-` / `podcast-` / `nomination-`),
 *   2. `CANDIDATE_ENTITY`, which the gallery groups by,
 *   3. which of the three `*Families()` builders actually emits it.
 *
 * A miscategorisation is silent everywhere else: the card renders, it just
 * renders somewhere it does not belong, and the only symptom is an admin on a
 * podcast page being offered a card about a person. So the agreement is pinned
 * here rather than left to review.
 */

import { CANDIDATE_ENTITY, CANDIDATE_KINDS, CANDIDATE_LABEL, type CandidateEntity, type CandidateKind } from "../../shared/types";
import { nominationFamilies, EMPTY_OUTCOME_PARTS, EMPTY_PLEDGE_PARTS } from "@/components/admin/hub/candidateFamilies";
import { podcastFamilies, speakerFamilies } from "../../shared/families";
import { PROD_SNAPSHOT } from "../../fixtures/prodSnapshot";
import { SHARE_IMAGES, SHARE_IMAGE_KEYS } from "../../registry";

const PREFIX: Record<CandidateEntity, string> = {
  nomination: "nomination-",
  podcast: "podcast-",
  speaker: "speaker-",
  episode: "episode-",
  poll: "poll-",
};

function entityOfPrefix(kind: CandidateKind): CandidateEntity {
  if (kind.startsWith("speaker-")) return "speaker";
  if (kind.startsWith("podcast-")) return "podcast";
  if (kind.startsWith("episode-")) return "episode";
  if (kind.startsWith("poll-")) return "poll";
  return "nomination";
}

describe("candidate kinds are named for their entity", () => {
  it("every kind's prefix matches its CANDIDATE_ENTITY", () => {
    for (const kind of CANDIDATE_KINDS) {
      expect([kind, CANDIDATE_ENTITY[kind]]).toEqual([kind, entityOfPrefix(kind)]);
      expect(kind.startsWith(PREFIX[CANDIDATE_ENTITY[kind]])).toBe(true);
    }
  });

  it("every kind has a label, and the label names the same entity", () => {
    const word: Record<CandidateEntity, string> = { nomination: "Nomination", podcast: "Podcast", speaker: "Speaker", episode: "Episode", poll: "Poll" };
    for (const kind of CANDIDATE_KINDS) {
      const label = CANDIDATE_LABEL[kind];
      expect(typeof label).toBe("string");
      expect(label.startsWith(`${word[CANDIDATE_ENTITY[kind]]} ·`)).toBe(true);
    }
  });

  it("CANDIDATE_KINDS holds every key of CANDIDATE_ENTITY, once", () => {
    const listed = [...CANDIDATE_KINDS].sort();
    const mapped = (Object.keys(CANDIDATE_ENTITY) as CandidateKind[]).sort();
    expect(listed).toEqual(mapped);
    expect(new Set(CANDIDATE_KINDS).size).toBe(CANDIDATE_KINDS.length);
  });
});

describe("the families a page offers all belong to that page", () => {
  const nominationParts = {
    card: PROD_SNAPSHOT.nomination,
    customTitle: null,
    quotes: [...PROD_SNAPSHOT.voices.quotes],
    question: {
      question: PROD_SNAPSHOT.question.question,
      asker: PROD_SNAPSHOT.question.asker,
      wantCount: PROD_SNAPSHOT.question.wantCount,
    },
    catalyst: { catalyst: PROD_SNAPSHOT.catalyst.catalyst, descriptor: PROD_SNAPSHOT.catalyst.descriptor },
    ...EMPTY_OUTCOME_PARTS,
    ...EMPTY_PLEDGE_PARTS,
  };

  it("nominationFamilies emits only nomination kinds", () => {
    for (const f of nominationFamilies({ ...nominationParts, pledgingUi: true })) {
      expect([f.kind, CANDIDATE_ENTITY[f.kind]]).toEqual([f.kind, "nomination"]);
    }
  });

  it("podcastFamilies emits only podcast kinds", () => {
    for (const f of podcastFamilies(PROD_SNAPSHOT.podcast)) {
      expect([f.kind, CANDIDATE_ENTITY[f.kind]]).toEqual([f.kind, "podcast"]);
    }
  });

  it("speakerFamilies emits only speaker kinds", () => {
    for (const f of speakerFamilies(PROD_SNAPSHOT.speaker, PROD_SNAPSHOT.speakerMomentum)) {
      expect([f.kind, CANDIDATE_ENTITY[f.kind]]).toEqual([f.kind, "speaker"]);
    }
  });

  it("the item inside a tile carries the tile's own kind", () => {
    const all = [
      ...nominationFamilies({ ...nominationParts, pledgingUi: true }),
      ...podcastFamilies(PROD_SNAPSHOT.podcast),
      ...speakerFamilies(PROD_SNAPSHOT.speaker, PROD_SNAPSHOT.speakerMomentum),
    ];
    for (const f of all) expect(f.item.kind).toBe(f.kind);
  });

  it("family ids are unique within an entity, so the gallery can key on them", () => {
    const ids = (list: Array<{ id: string }>) => list.map((f) => f.id);
    for (const list of [
      nominationFamilies({ ...nominationParts, pledgingUi: true }),
      podcastFamilies(PROD_SNAPSHOT.podcast),
      speakerFamilies(PROD_SNAPSHOT.speaker, PROD_SNAPSHOT.speakerMomentum),
    ]) {
      expect(new Set(ids(list)).size).toBe(list.length);
    }
  });

  /**
   * Every kind the register declares is reachable from some page. A kind that
   * no builder emits is a card nobody can ever pick, which is the failure this
   * whole file exists to make loud.
   *
   * `nomination-generic` is the ONE deliberate exception and it is named rather
   * than excused: it is the composer's freeform card, and a gallery tile for it
   * would have to invent its words.
   */
  it("every template is drawn by some registry entry (the registry is the one list)", () => {
    const named = new Set<string>(SHARE_IMAGE_KEYS.map((k) => SHARE_IMAGES[k].template));
    expect(CANDIDATE_KINDS.filter((k) => !named.has(k))).toEqual([]);
  });
});

describe("the pledging display gate decides whether money families exist at all", () => {
  const base = {
    card: PROD_SNAPSHOT.nomination,
    customTitle: null,
    quotes: [],
    question: { question: null, asker: null, wantCount: null },
    catalyst: { catalyst: null, descriptor: null },
    ...EMPTY_OUTCOME_PARTS,
    ...EMPTY_PLEDGE_PARTS,
  };

  it("off: no money family is offered, not even withheld", () => {
    const kinds = nominationFamilies({ ...base, pledgingUi: false }).map((f) => f.kind);
    expect(kinds.filter((k) => k.startsWith("nomination-pledge"))).toEqual([]);
  });

  // The fan's own pledge cards are drawn per invite code, and the hub has no fan: not gallery tiles.
  it("on: every page money family is offered", () => {
    const kinds = nominationFamilies({ ...base, pledgingUi: true }).map((f) => f.kind);
    expect(kinds.filter((k) => k.startsWith("nomination-pledge")).sort()).toEqual([
      "nomination-pledge-backer",
      "nomination-pledge-backers",
      "nomination-pledge-founding",
      "nomination-pledge-milestone",
      "nomination-pledge-pot",
    ]);
  });

  it("turning it off changes nothing else", () => {
    const off = nominationFamilies({ ...base, pledgingUi: false }).map((f) => f.kind);
    const on = nominationFamilies({ ...base, pledgingUi: true }).map((f) => f.kind);
    expect(on.filter((k) => !k.startsWith("nomination-pledge"))).toEqual(off);
  });
});
