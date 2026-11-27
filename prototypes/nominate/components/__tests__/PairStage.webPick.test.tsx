/**
 * Picking a web-search result mints the real profile AT THE TAP.
 *
 * The regression this guards: the pick callback was memoized with the first
 * render's (empty) search id, so every web pick carried `searchId: ""` and the
 * vote refused it as unresolvable without ever calling the create. The search
 * here lands AFTER mount, exactly as it does for a fan typing a name.
 */
import { useCallback, useState } from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Speaker } from "../data";

process.env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED = "true";

const IDLE = { people: [], searchId: "", loading: false, searched: false, failed: false, limited: false, notice: null };
const PERSON = { person_key: "chris-oliver-web", name: "Chris Oliver", image_url: "" };

jest.mock("../webSearch", () => ({
  useWebPeople: (query: string) =>
    query ? { ...IDLE, people: [PERSON], searchId: "search-42", searched: true } : IDLE,
}));
jest.mock("../commit", () => ({ ensureProfile: jest.fn() }));
jest.mock("sonner", () => ({ toast: { error: jest.fn() } }));
jest.mock("../useLiveRails", () => ({
  dedupeByKey: (xs: unknown[]) => xs,
  resolvedPairStatus: () => null,
  usePairStatus: () => ({ data: null }),
  useShowRail: () => ({ data: [] }),
  useSpeakerRail: () => ({ data: [] }),
}));
jest.mock("../fans", () => ({ useNominationFans: () => ({ fans: [] }) }));
// `fly` is stable across renders, as the real hook's useCallback is.
jest.mock("../hooks", () => {
  const flier = { flier: null, fly: (_a: unknown, _b: unknown, _c: unknown, done: () => void) => done() };
  return {
    artThumb: (x: string) => x,
    img: (x: string) => x,
    SPARKS: [],
    useReducedMotion: () => true,
    useFlier: () => flier,
  };
});
jest.mock("@/hooks/useAuthState", () => ({ useAuthState: () => ({ userInfo: null }) }));
jest.mock("@/hooks/queries/useFavoritePodcastsQuery", () => ({ useFavoritePodcastsQuery: () => ({ favorites: [] }) }));
jest.mock("@/hooks/queries/useFavoriteSpeakersQuery", () => ({ useFavoriteSpeakersQuery: () => ({ favorites: [] }) }));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));

const { PairStage } = require("../PairStage");
const { ensureProfile } = require("../commit");
const { toast } = require("sonner");

const noop = () => {};

/**
 * Holds the speaker the way NominateFlow does, with STABLE callbacks as it
 * passes them (`useCallback([])`): inline ones would re-create the stage's pick
 * callback every render and hide a stale closure.
 */
function Harness({ onPick, onClear }: { onPick: jest.Mock; onClear: jest.Mock }) {
  const [speaker, setSpeaker] = useState<Speaker | null>(null);
  const pick = useCallback((next: Speaker) => {
    onPick(next);
    setSpeaker(next);
  }, [onPick]);
  const clear = useCallback((side: string) => {
    onClear(side);
    setSpeaker(null);
  }, [onClear]);
  return (
    <PairStage
      speaker={speaker}
      show={null}
      onPickSpeaker={pick}
      onPickShow={noop}
      onClear={clear}
      onContinue={noop}
    />
  );
}

async function pickFromWeb() {
  fireEvent.change(screen.getByLabelText("Search speakers"), { target: { value: "chris oliver" } });
  const result = await screen.findByRole("button", { name: "Pick Chris Oliver from the web" });
  await act(async () => {
    fireEvent.click(result);
  });
}

describe("PairStage web pick", () => {
  beforeEach(() => jest.clearAllMocks());

  it("mints with the search that is on screen, then swaps in the real profile", async () => {
    const real: Speaker = {
      key: "chris-oliver-c7c7f6",
      slug: "chris-oliver-c7c7f6",
      handle: "excid3",
      name: "Chris Oliver",
      shortName: "Chris",
      imageUrl: "",
      openCount: 0,
      totalVotes: 0,
    };
    let answer: (v: unknown) => void = () => {};
    ensureProfile.mockReturnValue(new Promise((r) => (answer = r)));
    const onPick = jest.fn();
    render(<Harness onPick={onPick} onClear={jest.fn()} />);

    await pickFromWeb();

    expect(ensureProfile).toHaveBeenCalledTimes(1);
    expect(ensureProfile.mock.calls[0][0].web).toEqual({ searchId: "search-42", personKey: "chris-oliver-web" });
    // The web speaker lands at once, before the create answers.
    expect(onPick).toHaveBeenLastCalledWith(expect.objectContaining({ key: "web:chris-oliver-web" }));

    await act(async () => answer({ ok: true, speaker: real }));
    await waitFor(() => expect(onPick).toHaveBeenLastCalledWith(real));
  });

  it("undoes the pick and says why when the profile cannot be created", async () => {
    ensureProfile.mockResolvedValue({ ok: false, reason: "unresolvable" });
    const onClear = jest.fn();
    render(<Harness onPick={jest.fn()} onClear={onClear} />);

    await pickFromWeb();

    await waitFor(() => expect(toast.error).toHaveBeenCalledWith("Couldn't add Chris Oliver", expect.anything()));
    expect(onClear).toHaveBeenCalledWith("speaker");
  });
});
