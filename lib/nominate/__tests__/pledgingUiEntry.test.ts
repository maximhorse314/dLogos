import { resolveEntry, railFor, entryStepFor } from "../logic";
import type { Show, Speaker } from "../data";

/**
 * The voted journey with the pledging UI off.
 *
 * The fan's vote is already written, so the entry keeps its shape and only loses its
 * pledge STAGE: Vote -> Comment -> Rally. Anything that sent them back to the pair
 * picker would throw away the thing they just did.
 */
const SPEAKER: Speaker = {
  key: "profile:demis",
  name: "Demis Hassabis",
  handle: "demishassabis",
  slug: "demis-hassabis",
  profileId: "profile-1",
  imageUrl: null,
  totalVotes: 100,
  openCount: 2,
} as unknown as Speaker;

const SHOW: Show = {
  key: "podcast:dwarkesh",
  id: "podcast-1",
  name: "Dwarkesh Podcast",
  slug: "dwarkesh-podcast",
  artUrl: null,
  totals: { nominations: 10, votes: 100 },
} as unknown as Show;

describe("resolveEntry with the pledging UI off", () => {
  it("drops the pledge step from a voted journey", () => {
    const resolved = resolveEntry({ kind: "voted", pledge: true }, SPEAKER, SHOW, false);
    expect(resolved).toEqual({ kind: "voted", pledge: false });
    expect(railFor(resolved)).toEqual(["vote", "comment", "rally"]);
    expect(railFor(resolved)).not.toContain("pledge");
  });

  it("keeps the pledge step when the UI is on", () => {
    const resolved = resolveEntry({ kind: "voted", pledge: true }, SPEAKER, SHOW, true);
    // Vote · Pledge · Shape · Rally since C1 (2026-10-07).
    expect(railFor(resolved)).toEqual(["vote", "pledge", "comment", "rally"]);
  });

  it("defaults to on, so no caller silently loses its pledge step by omission", () => {
    expect(resolveEntry({ kind: "voted", pledge: true }, SPEAKER, SHOW)).toEqual({
      kind: "voted",
      pledge: true,
    });
  });

  /*
   * RESTATED (C1, 2026-10-07). A voted journey that keeps its pledge now opens on
   * Pledge, the step after the vote on its rail. The old "Comment either way" guarded
   * the legacy client flow, whose flag settled after mount; the App Router flow resolves
   * the entry on the server before first paint (`app/(standalone)/nominate/page.tsx`),
   * so the opening step is settled before the fan sees it.
   */
  it("opens a voted journey on Pledge when it keeps its pledge, on Comment when the UI is off", () => {
    expect(entryStepFor(resolveEntry({ kind: "voted", pledge: true }, SPEAKER, SHOW, false))).toBe(
      "comment"
    );
    expect(entryStepFor(resolveEntry({ kind: "voted", pledge: true }, SPEAKER, SHOW, true))).toBe(
      "pledge"
    );
  });

  it("leaves voice and rally entries alone", () => {
    expect(resolveEntry({ kind: "voice" }, SPEAKER, SHOW, false)).toEqual({ kind: "voice" });
    expect(resolveEntry({ kind: "rally" }, SPEAKER, SHOW, false)).toEqual({ kind: "rally" });
  });

  it("does not silently re-route a bare pledge takeover", () => {
    /*
     * The refusal for a pledge entry lives at the engage seam, which SAYS why
     * (PLEDGE_UNAVAILABLE_COPY). Degrading it here would open a different journey
     * instead, and would be unsound besides: this flag flips after the first render.
     */
    expect(resolveEntry({ kind: "pledge" }, SPEAKER, SHOW, false)).toEqual({ kind: "pledge" });
  });
});
