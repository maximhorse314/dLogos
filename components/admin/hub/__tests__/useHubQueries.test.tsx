// components/admin/hub/__tests__/useHubQueries.test.tsx
import React from "react";
import { act } from "@testing-library/react";

const refreshWhere = jest.fn(async (..._a: unknown[]) => []);
jest.mock("@/components/admin/hub/data/hubResource", () => ({
  ...jest.requireActual("@/components/admin/hub/data/hubResource"),
  refreshWhere: (...a: unknown[]) => refreshWhere(...a),
}));

import { useHubPrependPost } from "@/components/admin/hub/useHubQueries";
import type { HubPost } from "@/components/admin/hub/types";
import { renderWithHub } from "./testUtils";

/**
 * The re-read after a queued post, which is the only thing standing between the
 * "Sending" placeholder and a history that has not caught up yet.
 *
 * Two properties, and both are about failure rather than the happy path: a slow
 * worker must not leave the placeholder stranded (hence a second, later read),
 * and a modal that closes must not leave a re-read armed against a page nobody
 * is looking at.
 */

const POST: HubPost = {
  id: "pending:job-1",
  ruleKey: null,
  content: "on its way",
  cardUrl: null,
  postedAt: "2026-08-19T10:00:00.000Z",
  status: "posting",
  tweetUrl: null,
  isTest: false,
  source: "manual",
  postedBy: "ankit@dlogos.xyz",
};

function Harness({ onReady }: { onReady: (fire: (p: HubPost) => void) => void }) {
  const prepend = useHubPrependPost();
  // Braces, not a concise body: returning `prepend` would make React treat it as
  // the effect's CLEANUP and call it on unmount, arming the very timers the second
  // test asserts are gone.
  React.useEffect(() => {
    onReady(prepend);
  }, [onReady, prepend]);
  return null;
}

describe("useHubPrependPost", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    refreshWhere.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it("re-reads twice — once quickly, once late enough to cover a slow worker", async () => {
    let fire: ((p: HubPost) => void) | null = null;
    const { entity } = await renderWithHub(<Harness onReady={(f) => (fire = f)} />);
    const invalidate = refreshWhere;

    act(() => fire!(POST));
    expect(invalidate).not.toHaveBeenCalled();

    act(() => void jest.advanceTimersByTime(6_000));
    expect(invalidate).toHaveBeenCalledTimes(1);
    // The re-read covers this entity's keys only.
    const match = invalidate.mock.calls[0][0] as (key: string) => boolean;
    expect(match(`${entity.key}:milestones`)).toBe(true);
    expect(match("another-page:milestones")).toBe(false);

    act(() => void jest.advanceTimersByTime(14_000));
    expect(invalidate).toHaveBeenCalledTimes(2);

    // BOUNDED. Past the second read the history's own status column is the answer,
    // not a client that keeps asking.
    act(() => void jest.advanceTimersByTime(120_000));
    expect(invalidate).toHaveBeenCalledTimes(2);
  });

  it("cancels every armed read when the modal unmounts", async () => {
    let fire: ((p: HubPost) => void) | null = null;
    const { unmount } = await renderWithHub(<Harness onReady={(f) => (fire = f)} />);
    const invalidate = refreshWhere;

    act(() => fire!(POST));
    unmount();
    act(() => void jest.advanceTimersByTime(60_000));
    expect(invalidate).not.toHaveBeenCalled();
  });
});
