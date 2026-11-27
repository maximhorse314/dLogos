/*
 * The vote chokepoint is mocked, not exercised. Importing it for real pulls in
 * utils/auth -> frontendAuthService, which constructs a Supabase client at
 * MODULE LOAD and needs env this suite has no business supplying. ensureProfile
 * never calls it; only commitVote does, and that is a different test.
 */
jest.mock("@/lib/nomination/postNominationSignature", () => ({
  postNominationSignature: jest.fn(),
}));
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));

import { captureEvent } from "@/utils/analytics";
import { ensureProfile } from "../commit";
import { speakerFromWebPerson } from "../logic";
import type { Speaker } from "../data";

/**
 * Minting the real profile behind a web-search pick.
 *
 * This is the only WRITE the search lane performs. It runs when the fan TAPS a
 * result (PairStage) and again at commit, sharing one request; browsing results
 * never mints `profiles` rows. Successes are cached per (search, person) for the
 * page's lifetime, so each case below uses its own search id.
 */
describe("ensureProfile", () => {
  const realSpeaker: Speaker = {
    key: "michael-saylor",
    slug: "michael-saylor",
    handle: "saylor",
    name: "Michael Saylor",
    shortName: "Michael",
    imageUrl: "",
    openCount: 3,
    totalVotes: 1032,
  };

  let n = 0;
  const webPick = (searchId = `search-${++n}`) =>
    speakerFromWebPerson(
      { person_key: "naval-ravikant", name: "Naval Ravikant", image_url: "https://x.test/n.jpg" },
      searchId
    );

  const fetchMock = jest.fn();
  beforeEach(() => {
    fetchMock.mockReset();
    (captureEvent as jest.Mock).mockReset();
    global.fetch = fetchMock as unknown as typeof fetch;
  });

  it("leaves someone already on dLogos completely alone, with no request", async () => {
    const out = await ensureProfile(realSpeaker);
    expect(out).toEqual({ ok: true, speaker: realSpeaker });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  /*
   * An empty result set is deliberately never cached, so there is no cached
   * search to create from. Saying so beats posting a request that cannot work.
   */
  it("refuses to create when there is no cached search, without a request", async () => {
    const out = await ensureProfile(webPick(""));
    expect(out).toEqual({ ok: false, reason: "unresolvable" });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("creates from the cached (search_id, person_key) pair, never from a client-supplied person", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { created: true, profile: { slug: "naval-ravikant", x_handle: "@naval" } },
      }),
    });

    const pick = webPick();
    const out = await ensureProfile(pick);
    expect(out.ok).toBe(true);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v2/profiles/from-web-search");
    const body = JSON.parse((init as { body: string }).body);
    // Only the two identifiers. The server re-reads the cached result itself,
    // which is what stops a client inventing a person to create.
    expect(body).toEqual({ search_id: pick.web?.searchId, person_key: "naval-ravikant" });
    expect(body.name).toBeUndefined();
    expect(body.image_url).toBeUndefined();
  });

  it("returns the speaker as the database now knows them, and clears the web marker", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: { created: true, profile: { slug: "naval-ravikant", x_handle: "@Naval" } },
      }),
    });

    const out = await ensureProfile(webPick());
    if (!out.ok) throw new Error("expected success");
    expect(out.speaker.key).toBe("naval-ravikant");
    expect(out.speaker.slug).toBe("naval-ravikant");
    expect(out.speaker.handle).toBe("naval");
    // Cleared so a retry cannot create the same person twice.
    expect(out.speaker.web).toBeUndefined();
  });

  /*
   * THE ONE THAT MATTERS MOST. The server found profiles that may already be
   * this person. Picking between them is a human decision: guessing wrong
   * attributes a real vote to the wrong person, so this refuses rather than
   * resolving, and the UI asks the fan to search by name.
   */
  it("refuses to guess when the server reports existing candidates", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          created: false,
          profile: { slug: "naval-ravikant" },
          existing_candidates: [
            { slug: "naval-r", first_name: "Naval", last_name: "R" },
            { slug: "naval-ravikant-2", first_name: "Naval", last_name: "Ravikant" },
          ],
        },
      }),
    });

    const out = await ensureProfile(webPick());
    // The candidates ride along, so the UI can say the PROFILE exists and offer it.
    expect(out).toEqual({
      ok: false,
      reason: "needs-review",
      existing: [
        { slug: "naval-r", name: "Naval R" },
        { slug: "naval-ravikant-2", name: "Naval Ravikant" },
      ],
    });
  });

  it("reports unresolvable when creation fails or returns no identifier", async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      json: async () => ({ success: false, error: "nominee_create_failed" }),
    });
    expect(await ensureProfile(webPick())).toEqual({ ok: false, reason: "unresolvable" });

    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { created: true, profile: {} } }),
    });
    expect(await ensureProfile(webPick())).toEqual({ ok: false, reason: "unresolvable" });
  });

  /*
   * The tap mints, and the commit asks again moments later — often while the
   * tap's request is still in flight. One request, one answer, never two creates.
   */
  it("shares one request between the tap and the commit for the same pick", async () => {
    let answer: (v: unknown) => void = () => {};
    fetchMock.mockReturnValue(new Promise((r) => (answer = r)));
    const pick = webPick();

    const atTap = ensureProfile(pick);
    const atCommit = ensureProfile(pick);
    answer({
      ok: true,
      json: async () => ({ success: true, data: { created: true, profile: { slug: "naval-ravikant" } } }),
    });

    expect(await atTap).toEqual(await atCommit);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // A later ask for the same pick still makes no request.
    expect((await ensureProfile(pick)).ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("forgets a failure, so the fan can try the same pick again", async () => {
    const pick = webPick();
    fetchMock.mockResolvedValueOnce({ ok: false, json: async () => ({ success: false }) });
    expect(await ensureProfile(pick)).toEqual({ ok: false, reason: "unresolvable" });

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { created: true, profile: { slug: "naval-ravikant" } } }),
    });
    expect((await ensureProfile(pick)).ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("records nominee_created only when a row was really created", async () => {
    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { created: false, profile: { slug: "naval-ravikant" } } }),
    });
    await ensureProfile(webPick());
    expect(captureEvent).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ success: true, data: { created: true, profile: { slug: "naval-ravikant", x_handle: "@naval" } } }),
    });
    await ensureProfile(webPick());
    expect(captureEvent).toHaveBeenCalledWith("web_people_search_v1:nominee_created", {
      surface: "nominate_flow",
      person_key: "naval-ravikant",
      has_x_handle: true,
    });
  });

  it("reports unresolvable rather than throwing when the request itself fails", async () => {
    fetchMock.mockRejectedValue(new Error("network"));
    expect(await ensureProfile(webPick())).toEqual({ ok: false, reason: "unresolvable" });
  });
});
