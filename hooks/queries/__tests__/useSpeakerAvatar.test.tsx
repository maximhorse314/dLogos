// hooks/queries/__tests__/useSpeakerAvatar.test.tsx
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import React from "react";

import { useSpeakerAvatar } from "@/hooks/queries/useSpeakerAvatar";

function wrapper(client: QueryClient) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

function makeClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

function mockFetchResponse(body: unknown, ok = true) {
  (global.fetch as jest.Mock).mockResolvedValue({
    ok,
    json: async () => body,
  });
}

beforeEach(() => {
  global.fetch = jest.fn();
});

it("resolves a matching profile's image (proxied) and passes skipAutoCreate", async () => {
  mockFetchResponse({
    success: true,
    data: [
      { first_name: "David", last_name: "Senra", image_url: "https://pbs.twimg.com/senra.jpg" },
    ],
  });
  const { result } = renderHook(() => useSpeakerAvatar("David Senra"), {
    wrapper: wrapper(makeClient()),
  });
  await waitFor(() => expect(result.current).not.toBeNull());
  expect(result.current).toContain("senra.jpg");
  const url = (global.fetch as jest.Mock).mock.calls[0][0] as string;
  expect(url).toContain("/api/v2/profiles/search?name=David%20Senra");
  // Passive display lookup must never trigger the route's Apify auto-create.
  expect(url).toContain("skipAutoCreate=true");
});

it("rejects fuzzy hits whose name doesn't cover every query token", async () => {
  mockFetchResponse({
    success: true,
    data: [
      // A different "David" must not be shown as David Senra.
      { first_name: "David", last_name: "Goggins", image_url: "https://img/goggins.jpg" },
    ],
  });
  const { result } = renderHook(() => useSpeakerAvatar("David Senra"), {
    wrapper: wrapper(makeClient()),
  });
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  await waitFor(() => expect(result.current).toBeNull());
});

it("skips diarization placeholders and null speakers without fetching", () => {
  const client = makeClient();
  renderHook(() => useSpeakerAvatar("Speaker 2"), { wrapper: wrapper(client) });
  renderHook(() => useSpeakerAvatar(null), { wrapper: wrapper(client) });
  expect(global.fetch).not.toHaveBeenCalled();
});

it("returns null on API failure instead of throwing", async () => {
  mockFetchResponse({}, false);
  const { result } = renderHook(() => useSpeakerAvatar("Chris Williamson"), {
    wrapper: wrapper(makeClient()),
  });
  await waitFor(() => expect(global.fetch).toHaveBeenCalled());
  expect(result.current).toBeNull();
});
