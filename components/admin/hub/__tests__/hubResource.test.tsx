import React, { Suspense, use } from "react";
import { act, render, screen } from "@testing-library/react";
import { refreshResource, useResource } from "../data/hubResource";

function Reader({ k, load }: { k: string; load: () => Promise<string> }) {
  const { promise } = useResource(k, load);
  return <p>{use(promise)}</p>;
}

/** The hub read cache (`useResource`): one load per key, read with `use` inside `<Suspense>`, refreshable. */
it("reads a loaded value through Suspense", async () => {
  const load = jest.fn(async () => "hello");
  // React 19 retries a suspended render inside an awaited `act` only.
  await act(async () => {
    render(
      <Suspense fallback={<p>loading</p>}>
        <Reader k="t1" load={load} />
      </Suspense>,
    );
  });
  expect(await screen.findByText("hello")).toBeInTheDocument();
  expect(load).toHaveBeenCalledTimes(1);
});

it("refresh loads again and the reader shows the new answer; a second reader of the key shares the load", async () => {
  let n = 0;
  const load = jest.fn(async () => `v${++n}`);
  await act(async () => {
    render(
      <Suspense fallback={<p>loading</p>}>
        <Reader k="t2" load={load} />
        <Reader k="t2" load={load} />
      </Suspense>,
    );
  });
  expect(screen.getAllByText("v1")).toHaveLength(2);
  await act(async () => {
    await refreshResource("t2", load);
  });
  expect(screen.getAllByText("v2")).toHaveLength(2);
  expect(load).toHaveBeenCalledTimes(2);
});
