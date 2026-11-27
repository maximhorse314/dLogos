import React from "react";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { catalystsRefetchInterval, useCatalystResearch } from "../useLiveRails";
import { CATALYST_RESEARCH_POLL_INTERVAL_MS } from "@/constants/catalystResearch";

const speaker = { key: "k", slug: "michael-saylor-62a357", handle: "saylor", name: "Michael Saylor" } as never;
const show = { id: "pod-1", slug: "jre", name: "JRE" } as never;

function wrapper({ children }: { children: React.ReactNode }) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const originalFetch = global.fetch;
afterEach(() => {
  global.fetch = originalFetch;
});

function respond(status: string) {
  global.fetch = jest.fn(async () => ({ json: async () => ({ success: true, data: { status } }) })) as unknown as typeof fetch;
}

describe("catalystsRefetchInterval", () => {
  it("polls only while research runs", () => {
    expect(catalystsRefetchInterval(true, "running")).toBe(CATALYST_RESEARCH_POLL_INTERVAL_MS);
    expect(catalystsRefetchInterval(true, null)).toBe(CATALYST_RESEARCH_POLL_INTERVAL_MS);
    expect(catalystsRefetchInterval(true, "done")).toBe(false);
    expect(catalystsRefetchInterval(true, "failed")).toBe(false);
    expect(catalystsRefetchInterval(false, "running")).toBe(false);
  });
});

describe("useCatalystResearch", () => {
  it("does nothing until triggered", () => {
    respond("claimed");
    renderHook(() => useCatalystResearch(speaker, show, false), { wrapper });
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it("POSTs once per pairing and reports a start time when research runs", async () => {
    respond("claimed");
    const { result, rerender } = renderHook(({ t }) => useCatalystResearch(speaker, show, t), {
      wrapper,
      initialProps: { t: true },
    });
    await waitFor(() => expect(result.current).not.toBeNull());
    rerender({ t: true });
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect((global.fetch as jest.Mock).mock.calls[0][0]).toBe(
      "/api/v2/podcasts/pod-1/nominations/michael-saylor-62a357/catalysts/research",
    );
  });

  it("stays null when nothing runs (the nomination is ready)", async () => {
    respond("ready");
    const { result } = renderHook(() => useCatalystResearch(speaker, show, true), { wrapper });
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
    expect(result.current).toBeNull();
  });

  it("never fires for a web pick (no nomination exists yet)", () => {
    respond("claimed");
    renderHook(() => useCatalystResearch({ key: "web:x", slug: "", handle: "", name: "X" } as never, show, true), { wrapper });
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
