import { act, renderHook } from "@testing-library/react";
import { useShareLink } from "@/hooks/useShareLink";
import { __resetShareLinkClient, primeShareLink } from "@/lib/urlAliases/shareLinkClient";

const REF = { kind: "nomination" as const, podcast: "p1", profile: "g1" };
const LINK = { alias: "g-on-p", url: "https://dlogos.xyz/d/g-on-p", label: "dlogos.xyz/d/g-on-p" };

let fetchMock: jest.Mock;

beforeEach(() => {
  __resetShareLinkClient();
  fetchMock = jest.fn(async () => ({ json: async () => ({ success: true, data: { links: {} } }) }));
  (global as unknown as { fetch: jest.Mock }).fetch = fetchMock;
});

it("is null until known, then follows the cache", () => {
  const { result } = renderHook(() => useShareLink(REF));
  expect(result.current).toBeNull();
  act(() => primeShareLink(REF, LINK));
  expect(result.current).toEqual(LINK);
});

it("is null for no ref and asks for nothing", () => {
  const { result } = renderHook(() => useShareLink(null));
  expect(result.current).toBeNull();
  expect(fetchMock).not.toHaveBeenCalled();
});
