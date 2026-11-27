import { renderHook } from "@testing-library/react";
import { useEngageHashTrigger } from "../useEngageHashTrigger";
import { ENGAGE_INTENTS } from "@/components/nominate/nominateOpenConfig";

const openMock = jest.fn();
const replaceMock = jest.fn();

jest.mock("next/router", () => ({
  useRouter: () => ({
    asPath: "/podcasts/foo/guests/bar#rally",
    replace: replaceMock,
  }),
}));

const podcast = { id: "p1", slug: "foo" } as never;
const nominee = { id: "s1", x_handle: "@bar" } as never;

function setHash(h: string) {
  window.location.hash = h;
}

beforeEach(() => {
  openMock.mockClear();
  replaceMock.mockClear();
});

test("rally hash opens SHARE_NOMINATION at rally with nominee scoped context", () => {
  setHash("#rally");
  renderHook(() =>
    useEngageHashTrigger({ enabled: true, podcast, nominee, open: openMock }),
  );
  expect(replaceMock).toHaveBeenCalledWith(
    "/podcasts/foo/guests/bar",
    undefined,
    { shallow: true },
  );
  expect(openMock).toHaveBeenCalledWith(
    expect.objectContaining({
      intent: ENGAGE_INTENTS.SHARE_NOMINATION,
      startStep: "rally",
      context: "p1:bar",
      initialPodcast: podcast,
      initialSpeaker: nominee,
    }),
  );
});

test("vote hash opens START_CAMPAIGN at vote without context (shared intent)", () => {
  setHash("#vote");
  renderHook(() =>
    useEngageHashTrigger({ enabled: true, podcast, nominee: null, open: openMock }),
  );
  expect(openMock).toHaveBeenCalledWith(
    expect.objectContaining({
      intent: ENGAGE_INTENTS.START_CAMPAIGN,
      startStep: "vote",
      context: undefined,
    }),
  );
});

test("rally hash without nominee clears URL but does not open modal", () => {
  setHash("#rally");
  renderHook(() =>
    useEngageHashTrigger({ enabled: true, podcast, nominee: null, open: openMock }),
  );
  expect(replaceMock).toHaveBeenCalledWith(
    "/podcasts/foo/guests/bar",
    undefined,
    { shallow: true },
  );
  expect(openMock).not.toHaveBeenCalled();
});

test("unknown hash is a no-op", () => {
  setHash("#section");
  renderHook(() =>
    useEngageHashTrigger({ enabled: true, podcast, nominee, open: openMock }),
  );
  expect(replaceMock).not.toHaveBeenCalled();
  expect(openMock).not.toHaveBeenCalled();
});

/*
 * AR-2. The deep link a fan can be SENT, so it has to land on the takeover rather than on
 * a page they then have to find a control on. Same consumed-hash pattern as #comment and
 * #rally: the URL is cleaned first, so back-navigation cannot reopen the dialog.
 */
test("pledge hash opens PLEDGE at the pledge step, and consumes the hash", () => {
  setHash("#pledge");
  renderHook(() => useEngageHashTrigger({ enabled: true, podcast, nominee, open: openMock }));

  expect(replaceMock).toHaveBeenCalledWith(
    "/podcasts/foo/guests/bar",
    undefined,
    { shallow: true },
  );
  expect(openMock).toHaveBeenCalledWith(
    expect.objectContaining({
      intent: ENGAGE_INTENTS.PLEDGE,
      startStep: "pledge",
      initialPodcast: podcast,
      initialSpeaker: nominee,
    }),
  );
});

/*
 * context is derived purely from (podcastId, handle) now — the legacy
 * shared/scoped persist-key distinction (and the localStorage store it fed)
 * is gone, so there is no longer a reason to withhold it for any intent.
 */
test("pledge hash sends the pair as context, since both podcast and handle are known", () => {
  setHash("#pledge");
  renderHook(() => useEngageHashTrigger({ enabled: true, podcast, nominee, open: openMock }));
  expect(openMock).toHaveBeenCalledWith(
    expect.objectContaining({ context: "p1:bar" }),
  );
});

/*
 * A pledge needs the pair. V3PodcastPage calls this hook with a podcast and no nominee, so
 * without this the show page's #pledge would open a pledge dialog with nothing to pledge
 * to — and `canHandleEngageConfig` would refuse it anyway, which a fan would read as a
 * broken link.
 */
test("pledge hash without a nominee clears the URL and opens nothing", () => {
  setHash("#pledge");
  renderHook(() => useEngageHashTrigger({ enabled: true, podcast, nominee: null, open: openMock }));

  expect(replaceMock).toHaveBeenCalledWith(
    "/podcasts/foo/guests/bar",
    undefined,
    { shallow: true },
  );
  expect(openMock).not.toHaveBeenCalled();
});
