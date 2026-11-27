// ops-runner/src/__tests__/podcastIndexSpeakerCandidates.test.ts
import { MAX_CANDIDATES, buildCandidates, renderCandidates, type CandidateInput } from "../podcastIndex/speakers/candidates";
import { isPublicFigure, profileName } from "../podcastIndex/speakers/profiles";
import { prof } from "./helpers/speakerProfiles";

const joe = prof("p-joe", "Joe", "Rogan");
const dan = prof("p-dan", "Dan", "McClellan", { x_handle: "@danmcclellan" });
const saylor = prof("p-saylor", "Michael", "Saylor");
const jamie = prof("p-jamie", "Jamie", "Vernon");

const input = (over: Partial<CandidateInput> = {}): CandidateInput => ({
  hosts: [joe],
  noteHandles: [dan],
  noteLinks: [],
  nominees: [dan, saylor],
  prior: [jamie],
  identified: [],
  showAliases: [{ alias: "Jamie", profile: jamie }],
  title: "#2562 - Dan McClellan",
  description: "Dan McClellan talks scripture. With Bart Ehrman.",
  ...over,
});

describe("profiles", () => {
  it("names a profile from first and last name", () => expect(profileName(dan)).toBe("Dan McClellan"));
  it("a reserved profile or a KOL is a public figure; a signed-up fan is not", () => {
    expect(isPublicFigure(saylor)).toBe(true);
    expect(isPublicFigure(prof("f", "A", "B", { profile_type: "user", node_type: "kol" }))).toBe(true);
    expect(isPublicFigure(prof("f", "A", "B", { profile_type: "user", node_type: "fan" }))).toBe(false);
  });
});

describe("buildCandidates", () => {
  it("merges sources per profile, keeps hosts as hosts, adds unknown names from the metadata", () => {
    const c = buildCandidates(input());
    expect(c.map((x) => [x.key, x.name, x.profileId, x.roleHint, x.sources, x.aliases])).toEqual([
      ["c1", "Joe Rogan", "p-joe", "host", ["host"], []],
      ["c2", "Dan McClellan", "p-dan", "guest", ["notes_handle", "nominee"], []],
      ["c3", "Michael Saylor", "p-saylor", "guest", ["nominee"], []],
      ["c4", "Jamie Vernon", "p-jamie", "unknown", ["prior", "show_alias"], ["Jamie"]],
      ["c5", "Bart Ehrman", null, "guest", ["metadata"], []],
    ]);
  });

  it("caps the list", () => {
    const many = Array.from({ length: 60 }, (_, i) => prof(`n${i}`, "Person", `Number${String.fromCharCode(65 + (i % 26))}${i}`));
    expect(buildCandidates(input({ nominees: many })).length).toBe(MAX_CANDIDATES);
  });

  it("skips a profile with no name", () => {
    expect(buildCandidates(input({ hosts: [prof("p-x", null, null)], noteHandles: [], nominees: [], prior: [], showAliases: [], title: "", description: null }))).toEqual([]);
  });
});

describe("renderCandidates", () => {
  it("lists key, name, aliases, role hint and why", () => {
    expect(renderCandidates(buildCandidates(input())).split("\n")[3]).toBe(
      'c4: Jamie Vernon (on this show also called "Jamie"); role hint: unknown; why: prior, show_alias',
    );
    expect(renderCandidates([])).toBe("(none)");
  });
});
