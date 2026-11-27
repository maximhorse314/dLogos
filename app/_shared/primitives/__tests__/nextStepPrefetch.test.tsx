import { act, render } from "@testing-library/react";
import { useNextStepPrefetch } from "../nextStepPrefetch";

const prefetch = jest.fn();
jest.mock("next/navigation", () => ({ useRouter: () => ({ prefetch }) }));

function Step({ href }: { href: string | null }) {
  useNextStepPrefetch(href);
  return null;
}

const tick = (ms: number) => act(() => jest.advanceTimersByTimeAsync(ms));
const prefetched = () => prefetch.mock.calls.map(([href, options]) => [href, options?.kind]);

describe("useNextStepPrefetch", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    prefetch.mockClear();
    // jsdom has no requestIdleCallback: the Safari path (a short beat) unless a test installs one.
    delete (window as { requestIdleCallback?: unknown }).requestIdleCallback;
  });
  afterEach(() => jest.useRealTimers());

  it("waits for the href, then prefetches the whole next page once, after a beat", async () => {
    const { rerender } = render(<Step href={null} />);
    await tick(1000);
    expect(prefetched()).toEqual([]);
    rerender(<Step href="/nominate/rally?podcast=a&guest=b&sig=s1" />);
    await tick(199);
    expect(prefetched()).toEqual([]);
    await tick(1);
    expect(prefetched()).toEqual([["/nominate/rally?podcast=a&guest=b&sig=s1", "full"]]);
    rerender(<Step href={null} />);
    rerender(<Step href="/nominate/rally?podcast=a&guest=b&sig=s1" />);
    await tick(1000);
    expect(prefetched()).toHaveLength(1);
  });

  it("never prefetches an exit out of the flow or the picker", async () => {
    render(
      <>
        <Step href="/podcasts/a/guests/b" />
        <Step href="/nominate?podcast=a&guest=b" />
        <Step href="/explore" />
      </>,
    );
    await tick(1000);
    expect(prefetched()).toEqual([]);
  });

  it("drops a href that changed before its turn (a shuffle's passing pairs)", async () => {
    const { rerender } = render(<Step href="/nominate/comment?podcast=a&guest=b&door=1" />);
    await tick(100);
    rerender(<Step href="/nominate/pledge?podcast=a&guest=c" />);
    await tick(1000);
    expect(prefetched()).toEqual([["/nominate/pledge?podcast=a&guest=c", "full"]]);
  });

  it("runs on idle where the browser has it, with a deadline", async () => {
    const idle = jest.fn((run: () => void) => window.setTimeout(run, 50));
    window.requestIdleCallback = idle as unknown as typeof window.requestIdleCallback;
    window.cancelIdleCallback = ((handle: number) => window.clearTimeout(handle)) as typeof window.cancelIdleCallback;
    render(<Step href="/nominate/done?podcast=a&guest=d" />);
    await tick(50);
    expect(idle).toHaveBeenCalledWith(expect.any(Function), { timeout: 1000 });
    expect(prefetched()).toEqual([["/nominate/done?podcast=a&guest=d", "full"]]);
  });
});
