import { renderHook } from "@testing-library/react";
import { SWRConfig } from "swr";
import React from "react";

// Mock the auth util so importing the hook doesn't drag in a real Supabase client.
jest.mock("@/utils/auth", () => ({
  getFEAccessToken: jest.fn(() => Promise.resolve("mock-token")),
}));

import { useTopics } from "../useTopics";
import type { Topic } from "@/interfaces/podcast";

const createWrapper = () => {
  const Wrapper = ({ children }: { children: React.ReactNode }) =>
    React.createElement(
      SWRConfig,
      { value: { provider: () => new Map(), dedupingInterval: 0 } },
      children,
    );
  Wrapper.displayName = "SWRTestWrapper";
  return Wrapper;
};

const mockFetch = jest.fn();
global.fetch = mockFetch;

const SEED_TOPIC: Topic = {
  id: "topic-1",
  type: "statement",
  title: "Should AI regulate itself?",
  votes_count: 7,
} as Topic;

describe("useTopics — initialTopics fallback (nomination page SSR fix)", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch.mockReset();
    // Never resolves within the test — mirrors SSR/first-paint, where no
    // client fetch has completed yet. If the hook needed the network to show
    // content, `topics` would stay empty and `isLoading` would stay true.
    mockFetch.mockImplementation(() => new Promise(() => {}));
  });

  it("surfaces initialTopics synchronously with isLoading false, no fetch required", () => {
    const { result } = renderHook(
      () =>
        useTopics({
          podcastId: "pod-1",
          speakerProfileId: "nominee-1",
          type: "statement",
          sort: "most_recent",
          initialTopics: [SEED_TOPIC],
        }),
      { wrapper: createWrapper() },
    );

    // The exact assertion the "Shape the Discussion" SSR bug hinged on: a
    // component gating its loading branch on `isLoading` must not show a
    // spinner when SSR-fetched data is available, even though this call's
    // own `sort` ("most_recent") differs from the SSR fetch's ("most_upvoted").
    expect(result.current.isLoading).toBe(false);
    expect(result.current.topics).toHaveLength(1);
    expect(result.current.topics[0].title).toBe("Should AI regulate itself?");
  });

  it("without initialTopics, shows the loading state on first render (control case)", () => {
    const { result } = renderHook(
      () =>
        useTopics({
          podcastId: "pod-1",
          speakerProfileId: "nominee-1",
          type: "statement",
          sort: "most_recent",
        }),
      { wrapper: createWrapper() },
    );

    expect(result.current.topics).toHaveLength(0);
    expect(result.current.isLoading).toBe(true);
  });
});
