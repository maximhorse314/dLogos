import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useSearchEmptyState } from "../useSearchEmptyState";

const nominee = { first_name: "Sam", last_name: "Altman", slug: "sam-altman-x", x_handle: "@sama", image_url: null };

function respond(url: string) {
  if (url.includes("/nominations/hottest")) {
    return {
      nominations: [
        { nominee_profile_id: "n1", x_handle: "@sama", nominee, podcast: { id: "p1", name: "JRE", slug: "jre", image_url: null } },
        { nominee_profile_id: "n2", x_handle: null, nominee: null, podcast: { id: "p1", name: "JRE", slug: "jre" } },
      ],
    };
  }
  if (url.includes("/api/v2/kols")) {
    return { kols: [{ id: "k1", slug: "john-c", x_handle: "@jc", first_name: "John", last_name: "Carmack", username: null, image_url: null }] };
  }
  return { podcasts: [{ id: "pc1", name: "Acquired", slug: "acquired", image_url: "/images/podcast_banner.png" }] };
}

function wrapper() {
  const client = new QueryClient();
  const Wrapper = ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
  return Wrapper;
}

describe("useSearchEmptyState", () => {
  const realFetch = (global as any).fetch;
  const mockFetch = (impl: any) => {
    const fn = jest.fn(impl);
    (global as any).fetch = fn;
    return fn;
  };
  afterEach(() => {
    (global as any).fetch = realFetch;
  });

  it("does not fetch while the overlay is closed", () => {
    const spy = mockFetch(async () => ({ ok: true, json: async () => ({}) }));
    renderHook(() => useSearchEmptyState(false), { wrapper: wrapper() });
    expect(spy).not.toHaveBeenCalled();
  });

  it("builds tiles for the three rows with the 30-day windows", async () => {
    const spy = mockFetch(async (url: any) => ({
      ok: true,
      json: async () => ({ success: true, data: respond(String(url)) }),
    }));
    const { result } = renderHook(() => useSearchEmptyState(true), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.podcasts).toHaveLength(1));

    expect(result.current.nominations).toEqual([
      expect.objectContaining({ name: "Sam Altman", href: "/podcasts/jre/guests/sam-altman-x" }),
    ]);
    expect(result.current.speakers[0]).toEqual(expect.objectContaining({ name: "John Carmack" }));
    expect(result.current.podcasts[0].href).toBe("/podcasts/acquired");

    const urls = spy.mock.calls.map((c: any) => String(c[0]));
    expect(urls.some((u) => u.includes("nominations/hottest") && u.includes("days=30"))).toBe(true);
    expect(urls.some((u) => u.includes("/kols") && u.includes("period_days=30"))).toBe(true);
    expect(urls.some((u) => u.includes("/podcasts") && u.includes("days=30"))).toBe(true);
  });

  it("gives nomination tiles the show's artwork as a corner badge, and only them", async () => {
    mockFetch(async (url: any) => {
      const data = respond(String(url)) as any;
      if (String(url).includes("/nominations/hottest")) {
        data.nominations = [
          { ...data.nominations[0], podcast: { id: "p1", name: "JRE", slug: "jre", image_url: "https://cdn.example.com/jre.jpg" } },
          { ...data.nominations[0], nominee_profile_id: "n3", podcast: { id: "p2", name: "Acquired", slug: "acquired", image_url: null } },
        ];
      }
      return { ok: true, json: async () => ({ success: true, data }) };
    });
    const { result } = renderHook(() => useSearchEmptyState(true), { wrapper: wrapper() });
    await waitFor(() => expect(result.current.nominations).toHaveLength(2));
    await waitFor(() => expect(result.current.podcasts).toHaveLength(1));
    expect(result.current.nominations[0].badgeImage).toContain("jre.jpg");
    expect(result.current.nominations[1].badgeImage).toBeNull();
    expect(result.current.speakers.every((t) => !t.badgeImage)).toBe(true);
    expect(result.current.podcasts.every((t) => !t.badgeImage)).toBe(true);
  });

  it("returns empty rows when an endpoint fails", async () => {
    mockFetch(async () => ({ ok: false, json: async () => ({}) }));
    const { result } = renderHook(() => useSearchEmptyState(true), { wrapper: wrapper() });
    await new Promise((r) => setTimeout(r, 50));
    expect(result.current.nominations).toEqual([]);
    expect(result.current.speakers).toEqual([]);
    expect(result.current.podcasts).toEqual([]);
  });
});
