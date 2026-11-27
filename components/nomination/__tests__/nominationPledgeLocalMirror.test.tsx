/**
 * `myPledgeCents` comes from the local pledge mirror (S7): 0 on the server render so the
 * markup matches, the mirrored amount on the client, re-read when the nominee changes.
 */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook } from "@testing-library/react";
import React from "react";
import { renderToString } from "react-dom/server";

import { useNominationPledgeData } from "@/components/nomination/useNominationPledgeData";
import { localPledgeStorageKey, LOCAL_PLEDGE_TTL_MS } from "@/lib/pledging/localPledge";

const PODCAST_ID = "pod-1";

function mirror(nomineeId: string, cents: number, t = Date.now()) {
  window.localStorage.setItem(localPledgeStorageKey(PODCAST_ID, nomineeId), JSON.stringify({ amount_cents: cents, t }));
}

function Providers({ children }: { children: React.ReactNode }) {
  const [client] = React.useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }));
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

beforeEach(() => {
  window.localStorage.clear();
  // Stats/board reads are off (enabled: false); nothing should fetch.
  global.fetch = jest.fn() as unknown as typeof fetch;
});

function read(nomineeProfileId: string) {
  return renderHook(
    ({ nominee }: { nominee: string }) =>
      useNominationPledgeData({ podcastId: PODCAST_ID, nomineeProfileId: nominee, enabled: false }),
    { wrapper: Providers, initialProps: { nominee: nomineeProfileId } },
  );
}

it("reads 0 on the server render even when a mirror exists", () => {
  mirror("nom-a", 2500);
  function Probe() {
    const { myPledgeCents } = useNominationPledgeData({ podcastId: PODCAST_ID, nomineeProfileId: "nom-a", enabled: false });
    return <output>{myPledgeCents}</output>;
  }
  const html = renderToString(
    <Providers>
      <Probe />
    </Providers>,
  );
  expect(html).toBe("<output>0</output>");
});

it("reads the mirrored amount on the client", () => {
  mirror("nom-a", 2500);
  const { result } = read("nom-a");
  expect(result.current.myPledgeCents).toBe(2500);
});

it("re-reads when the nominee changes", () => {
  mirror("nom-a", 2500);
  mirror("nom-b", 700);
  const { result, rerender } = read("nom-a");
  expect(result.current.myPledgeCents).toBe(2500);
  rerender({ nominee: "nom-b" });
  expect(result.current.myPledgeCents).toBe(700);
  rerender({ nominee: "nom-c" });
  expect(result.current.myPledgeCents).toBe(0);
});

it("reads 0 for an expired mirror", () => {
  mirror("nom-a", 2500, Date.now() - LOCAL_PLEDGE_TTL_MS - 1000);
  const { result } = read("nom-a");
  expect(result.current.myPledgeCents).toBe(0);
  expect(global.fetch).not.toHaveBeenCalled();
});
