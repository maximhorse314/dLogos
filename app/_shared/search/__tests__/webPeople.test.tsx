import { renderHook, waitFor } from "@testing-library/react";
import { createNomineeFromWeb, useWebPeopleSearch } from "../webPeople";
import type { WebPeopleSearchResult } from "@/services/webPeopleSearch/types";

/**
 * Ported from `hooks/queries/__tests__/useWebPeopleSearch.test.tsx` (the
 * TanStack original). The answers are kept per page lifetime, so each test
 * searches its own name.
 */

const mockCapture = jest.fn();
const mockMint = jest.fn();
jest.mock("../actions", () => ({ mintWebPersonAction: (...a: unknown[]) => mockMint(...a) }));
jest.mock("@/utils/analytics", () => ({
  captureEvent: (...args: unknown[]) => mockCapture(...args),
}));

const result = (query: string): WebPeopleSearchResult => ({
  search_id: "s-1",
  query,
  provider: "anthropic",
  cached: false,
  people: [
    { person_key: "pk-1", name: "Ada Lovelace", headline: "Mathematician", profiles: [] },
    { person_key: "pk-2", name: "Ada B.", headline: "Engineer", profiles: [] },
  ],
});

beforeEach(() => {
  jest.clearAllMocks();
  window.sessionStorage.clear();
  global.fetch = jest.fn();
});

test("does not fetch when disabled or query normalizes below 4 chars", async () => {
  const disabled = renderHook(() => useWebPeopleSearch("ada lovelace", { enabled: false, surface: "engage_picker" }));
  const short = renderHook(() => useWebPeopleSearch(" @ab ", { enabled: true, surface: "search_overlay" }));
  await new Promise((r) => setTimeout(r, 20));
  expect(global.fetch).not.toHaveBeenCalled();
  expect(disabled.result.current.isFetching).toBe(false);
  expect(short.result.current.isFetching).toBe(false);
});

test("unwraps the envelope and fires the performed event exactly once", async () => {
  const data = result("ada lovelace");
  (global.fetch as jest.Mock).mockResolvedValueOnce({ ok: true, json: async () => ({ success: true, data }) });
  const { result: hook } = renderHook(() => useWebPeopleSearch("Ada Lovelace", { enabled: true, surface: "engage_picker" }));
  await waitFor(() => expect(hook.current.data).toEqual(data));
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(global.fetch).toHaveBeenCalledWith(
    "/api/v2/search/web-people?q=ada%20lovelace&surface=engage_picker",
    expect.objectContaining({ signal: expect.anything() }),
  );
  expect(mockCapture).toHaveBeenCalledTimes(1);
  expect(mockCapture).toHaveBeenCalledWith("web_people_search_v1:performed", {
    query: "ada lovelace",
    surface: "engage_picker",
    result_count: 2,
    cached: false,
    provider: "anthropic",
  });

  // A kept answer is a replay: no request, no capture, even from a second mount.
  const again = renderHook(() => useWebPeopleSearch("ada  lovelace", { enabled: true, surface: "engage_picker" }));
  expect(again.result.current.data).toEqual(data);
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(mockCapture).toHaveBeenCalledTimes(1);
});

test("surfaces error state on a success:false body without retrying", async () => {
  (global.fetch as jest.Mock).mockResolvedValueOnce({
    ok: true,
    json: async () => ({ success: false, error: "PROVIDER_DOWN", data: null }),
  });
  jest.spyOn(console, "error").mockImplementation(() => {});
  const { result: hook } = renderHook(() => useWebPeopleSearch("Alan Turing", { enabled: true, surface: "search_overlay" }));
  await waitFor(() => expect(hook.current.isError).toBe(true));
  expect(global.fetch).toHaveBeenCalledTimes(1);
  expect(mockCapture).not.toHaveBeenCalled();
});

test("spends the session budget per network search, then holds back and says so", async () => {
  window.sessionStorage.setItem("dlogos_web_searches_this_session", "9");
  const data = result("claude shannon");
  (global.fetch as jest.Mock).mockResolvedValue({ ok: true, status: 200, json: async () => ({ success: true, data }) });
  const first = renderHook(() => useWebPeopleSearch("claude shannon", { enabled: true, surface: "search_overlay" }));
  await waitFor(() => expect(first.result.current.data).toEqual(data));
  expect(window.sessionStorage.getItem("dlogos_web_searches_this_session")).toBe("10");

  const second = renderHook(() => useWebPeopleSearch("grace hopper", { enabled: true, surface: "search_overlay" }));
  expect(second.result.current.limited).toBe(true);
  expect(global.fetch).toHaveBeenCalledTimes(1);
});

test("createNomineeFromWeb mints through the action and hands back its data (the action captures a real create)", async () => {
  const profile = { id: "p1", slug: "ada", first_name: "Ada", last_name: null, bio: null, image_url: null, x_handle: "@ada" };
  mockMint.mockResolvedValueOnce({ success: true, data: { created: true, profile }, error: null });
  await expect(createNomineeFromWeb({ search_id: "s-1", person_key: "pk-1", force: true, surface: "search_overlay" })).resolves.toEqual({ created: true, profile });
  expect(mockMint).toHaveBeenCalledWith({ searchId: "s-1", personKey: "pk-1", force: true, surface: "search_overlay" });
  mockMint.mockResolvedValueOnce({ success: false, data: null, error: "web_search_expired", message: "That search expired." });
  await expect(createNomineeFromWeb({ search_id: "s-1", person_key: "pk-1", surface: "search_overlay" })).rejects.toThrow("web_search_expired");
  expect(mockCapture).not.toHaveBeenCalledWith("web_people_search_v1:nominee_created", expect.anything());
});

