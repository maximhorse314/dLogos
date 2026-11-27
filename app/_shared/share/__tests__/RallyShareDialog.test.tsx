import React from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import type { Podcast } from "@/interfaces/podcast";
import { SITE_URL } from "@/lib/seo";
import { RallyShareDialog } from "../RallyShareDialog";

/**
 * The rally share sheet keeps `UniversalShare`'s direct-rally contract: the
 * heading per subject, the `share_v1:*` target through `useShare` (surface
 * `universal_rally`), the page's stored card shown (asked of the server by the
 * preview, by identity) — and shares the CANONICAL link, not the window's, with
 * no `?t=` for a page's own default card.
 */

const share = jest.fn();
const useShare = jest.fn((_args: unknown) => ({ share, copied: false, canNativeShare: false }));
jest.mock("@/hooks/useShare", () => ({ useShare: (args: unknown) => useShare(args) }));
type PreviewProps = { request: unknown; onShown?: (shown: { index: number; ready: boolean; token: string | null }) => void };
const ShareImagePreview = jest.fn((_props: PreviewProps) => null);
jest.mock("../ShareImagePreview", () => ({ ShareImagePreview: (props: PreviewProps) => ShareImagePreview(props) }));
/** The carousel reporting the slide on screen (index, whether its image exists, its ?t=). */
const report = (shown: { index: number; ready: boolean; token: string | null }) =>
  act(() => ShareImagePreview.mock.calls[ShareImagePreview.mock.calls.length - 1][0].onShown?.(shown));
jest.mock("@/components/ui/use-toast", () => ({ toast: jest.fn() }));
jest.mock("@/app/(app)/_components/shell/islands/LazyToaster", () => ({ LazyToaster: () => null }));
// The fan's boost on the nominee (a Server Action read for the share event): none.
const loadMyBoostCents = jest.fn(async (_raw: unknown) => ({ success: true, data: 0 }));
jest.mock("@/app/_shared/pledges/actions", () => ({ loadMyBoostCents: (raw: unknown) => loadMyBoostCents(raw) }));

const podcast = { id: "pod-1", slug: "my-pod", name: "My Pod", image_url: null, host_x_handle: null } as unknown as Podcast;

type ShareArgs = { url: string; surface: string; target: Record<string, unknown>; text: string };
const lastArgs = () => useShare.mock.calls[useShare.mock.calls.length - 1][0] as ShareArgs;

beforeEach(() => {
  jest.clearAllMocks();
  window.history.pushState({}, "", "/podcasts/my-pod?ref=someone");
});

test("a podcast share links to the show's canonical page, with no ?t= for its own card", () => {
  render(<RallyShareDialog onClose={jest.fn()} podcast={podcast} sharePodcast />);
  report({ index: 0, ready: true, token: null });
  expect(screen.getAllByText("Share My Pod").length).toBeGreaterThan(0);
  const args = lastArgs();
  expect(args.url).toBe(`${SITE_URL}/podcasts/my-pod`);
  expect(args.surface).toBe("universal_rally");
  expect(args.target).toEqual({ kind: "podcast", podcastId: "pod-1", podcastName: "My Pod", podcastSlug: "my-pod" });
  // The show's default card, by identity.
  expect(ShareImagePreview.mock.calls[0][0].request).toEqual({ ref: { page: "podcast", ids: { podcast: "my-pod" } }, image: "podcast.default" });
});

test("a nomination share names the card the server stored, once it is there", () => {
  const voteResult = { nominee: { id: "n1", slug: "ada-l", x_handle: "@ada", first_name: "Ada" }, votesCount: 3 };
  const view = render(<RallyShareDialog onClose={jest.fn()} podcast={podcast} voteResult={voteResult as never} />);
  expect(lastArgs().url).toBe(`${SITE_URL}/podcasts/my-pod/guests/ada-l`);
  expect(loadMyBoostCents).toHaveBeenCalledWith({ podcastId: "pod-1", nomineeProfileId: "n1", xHandle: null });
  expect(ShareImagePreview.mock.calls[0][0].request).toEqual({ ref: { page: "nomination", ids: { podcast: "my-pod", person: "ada-l" } }, image: "nomination.default" });
  report({ index: 0, ready: false, token: "gdd" });
  expect(lastArgs().url).toBe(`${SITE_URL}/podcasts/my-pod/guests/ada-l`);
  report({ index: 0, ready: true, token: "gdd" });
  view.rerender(<RallyShareDialog onClose={jest.fn()} podcast={podcast} voteResult={voteResult as never} />);
  expect(lastArgs().url).toBe(`${SITE_URL}/podcasts/my-pod/guests/ada-l?t=gdd`);
});

test("a fan profile shows no share card (a fan has none)", () => {
  const card = { name: "Bo", xHandle: "bo", slug: "bo", profileUrl: `${SITE_URL}/profiles/bo` };
  render(<RallyShareDialog onClose={jest.fn()} shareFan={card} />);
  expect(ShareImagePreview).not.toHaveBeenCalled();
  expect(lastArgs().url).toBe(`${SITE_URL}/profiles/bo`);
});

test("a speaker share links to the profile URL the page hands it", () => {
  const card = { name: "Ada L", xHandle: "ada", slug: "ada-l", profileUrl: `${SITE_URL}/profiles/ada-l` };
  render(<RallyShareDialog onClose={jest.fn()} shareSpeaker={card} />);
  const args = lastArgs();
  expect(args.url).toBe(`${SITE_URL}/profiles/ada-l`);
  expect(args.target).toEqual({ kind: "profile", profileType: "speaker", xHandle: "ada", profileSlug: `${SITE_URL}/profiles/ada-l` });
  expect(args.text).toContain("@ada should be on more podcasts");
  expect(ShareImagePreview.mock.calls[0][0].request).toEqual({ ref: { page: "speaker", ids: { person: "ada-l" } }, image: "speaker.default" });
});

test("Share on X goes through the chokepoint; Share later and Escape close", () => {
  const onClose = jest.fn();
  render(<RallyShareDialog onClose={onClose} podcast={podcast} shareEpisode={{ title: "Ep", guestName: "G", date: "d", duration: "1h" }} />);
  fireEvent.click(screen.getAllByRole("button", { name: "Share on X" })[0]);
  expect(share).toHaveBeenCalledWith("x");
  expect(lastArgs().target).toEqual({ kind: "content", contentType: "episode", title: "Ep" });
  fireEvent.click(screen.getAllByText("Share later")[0]);
  fireEvent.keyDown(document, { key: "Escape" });
  expect(onClose).toHaveBeenCalledTimes(2);
});
