import { newPairingRooms } from "../newPairings";
import type { SpinScopeData } from "@/prototypes/spin/components/scopeLogic";
import type { SpinCard } from "@/prototypes/spin/components/types";

const show = { key: "p-show", name: "Still Standing", host: "", imageUrl: "https://img/show.jpg", dlogosId: "pod-1", dlogosSlug: "still-standing", categories: ["psychology"] };
const person = (key: string, slug: string | null, handle: string | null = null) => ({
  key,
  name: `Person ${key}`,
  tagline: "",
  imageUrl: `https://img/${key}.jpg`,
  dlogosSlug: slug,
  xHandle: handle,
});
const card = (speakerKey: string, showKey: string, existing: SpinCard["existing"]) =>
  ({ speakerKey, showKey, verdict: "uncharted", headline: "", line: "", sources: [], existing, origin: "researched" }) as unknown as SpinCard;

describe("newPairingRooms on a podcast page (the show held)", () => {
  const spin: SpinScopeData = {
    lock: "show",
    pinnedKey: "p-show",
    shows: [show],
    speakers: [person("real", "real-1"), person("researched", "res-1", "@Res"), person("near", "near-1"), person("elsewhere", null)],
    cards: [card("real", "p-show", { votes: 4, href: "/x" }), card("researched", "p-show", null)],
    candidates: ["near", "elsewhere"],
    asOf: "",
  };
  const rooms = newPairingRooms(spin, null);

  it("offers the researched pairings nobody has nominated, then the nearest candidates", () => {
    expect(rooms.map((r) => r.nomineeSlug)).toEqual(["res-1", "near-1"]);
  });

  it("never offers a real nomination (it is in the deck already) or a person with no profile here", () => {
    expect(rooms.find((r) => r.nomineeSlug === "real-1")).toBeUndefined();
    expect(rooms).toHaveLength(2);
  });

  it("marks each as a new pairing on this show, with no votes", () => {
    expect(rooms[0]).toMatchObject({
      id: "pod-1:res-1",
      podcastId: "pod-1",
      podcastSlug: "still-standing",
      show: "Still Standing",
      guest: "Person researched",
      xHandle: "res",
      votes: 0,
      votes7d: 0,
      fresh: false,
      fill: true,
      nomineeProfileId: null,
    });
    expect(rooms[0].domains.length).toBeGreaterThan(0);
  });
});

describe("newPairingRooms on a speaker page (the person held)", () => {
  const spin: SpinScopeData = {
    lock: "speaker",
    pinnedKey: "me",
    speakers: [person("me", "me-slug", "@Me")],
    shows: [
      { key: "s1", name: "Show One", host: "", imageUrl: "", dlogosId: "pod-a", dlogosSlug: "show-one" },
      { key: "s2", name: "Not here", host: "", imageUrl: "", dlogosId: null, dlogosSlug: null },
    ],
    cards: [],
    candidates: ["s1", "s2"],
    asOf: "",
  };

  it("pairs the person with shows that exist here, carrying the page's profile id", () => {
    const rooms = newPairingRooms(spin, "profile-1");
    expect(rooms).toHaveLength(1);
    expect(rooms[0]).toMatchObject({ id: "pod-a:me-slug", nomineeSlug: "me-slug", nomineeProfileId: "profile-1", show: "Show One", fill: true });
  });
});
