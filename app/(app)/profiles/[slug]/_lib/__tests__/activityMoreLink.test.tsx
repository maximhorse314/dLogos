import { act, render } from "@testing-library/react";
import { ActivityMore } from "../../_components/islands/ActivityMore";

/** A `?activity_page=` arrival: the first footer asks for the pages after the first, clamped. */
describe("the activity footer's ?activity_page= arrival", () => {
  const arrive = async (page: number, linkMaxPage?: number) => {
    window.history.replaceState(null, "", `/profiles/fan-abc123?activity_page=${page}`);
    const load = jest.fn(async () => <p>more rows</p>);
    await act(async () => {
      render(<ActivityMore load={load} next={2} hasMore linkMaxPage={linkMaxPage} />);
    });
    return load;
  };

  afterEach(() => window.history.replaceState(null, "", "/"));

  it("reads pages 2..N in one request", async () => {
    expect((await arrive(7, 20)).mock.calls).toEqual([[JSON.stringify({ from: 2, to: 7 })]]);
  });

  it("clamps N to the link's last page and writes that page back to the URL", async () => {
    expect((await arrive(500, 20)).mock.calls).toEqual([[JSON.stringify({ from: 2, to: 20 })]]);
    expect(new URLSearchParams(window.location.search).get("activity_page")).toBe("20");
  });

  it("asks for no page past the feed's own last page", async () => {
    expect((await arrive(9, 3)).mock.calls).toEqual([[JSON.stringify({ from: 2, to: 3 })]]);
  });
});
