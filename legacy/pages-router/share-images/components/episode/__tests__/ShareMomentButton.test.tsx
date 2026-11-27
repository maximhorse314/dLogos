import React from "react";
import { render, screen, fireEvent, act } from "@testing-library/react";
import { ShareMomentButton } from "../ShareMomentButton";

const mockShare = jest.fn();
let boundTarget: any = null;
jest.mock("@/hooks/useShare", () => ({
  useShare: (opts: any) => {
    boundTarget = opts;
    return { share: mockShare, copied: false, canNativeShare: false };
  },
}));
let seekCb: ((s: number) => void) | null = null;
jest.mock("../../../../../../components/episode/playerContext", () => ({
  useEpisodePlayer: () => ({
    getCurrentSeconds: () => 92,
    seekTo: jest.fn(),
    isPlaying: () => false,
    onSeek: (cb: (s: number) => void) => {
      seekCb = cb;
      return () => {
        seekCb = null;
      };
    },
  }),
}));

const episode = { id: "uuid-1", title: "Great Ep", slug: "great-ep" };
const podcast = { slug: "pod", name: "Pod" };

function openPopover() {
  render(<ShareMomentButton episode={episode} podcast={podcast} />);
  fireEvent.click(screen.getByRole("button", { name: /share this moment/i }));
}

beforeEach(() => {
  jest.clearAllMocks();
  seekCb = null;
});

test("opens at the playhead and shares a clip target with the ?t= url", () => {
  openPopover();
  expect(screen.getByText("1:32")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /copy/i }));
  expect(mockShare).toHaveBeenCalledWith("copy_link");
  expect(boundTarget.target).toMatchObject({
    kind: "content",
    contentType: "clip",
    contentId: "uuid-1",
  });
  expect(boundTarget.url).toContain("/podcasts/pod/episodes/great-ep?t=92");
});

test("nudge buttons adjust the timestamp", () => {
  openPopover();
  fireEvent.click(screen.getByRole("button", { name: /back 5 seconds/i }));
  expect(screen.getByText("1:27")).toBeInTheDocument();
});

test("brand theme swatches: purple default, gold / white / black options", () => {
  openPopover();
  expect(screen.getByTestId("moment-card-preview")).toHaveAttribute("data-theme", "purple");
  fireEvent.click(screen.getByRole("button", { name: /white theme/i }));
  expect(screen.getByTestId("moment-card-preview")).toHaveAttribute("data-theme", "white");
  fireEvent.click(screen.getByRole("button", { name: /black theme/i }));
  expect(screen.getByTestId("moment-card-preview")).toHaveAttribute("data-theme", "black");
  fireEvent.click(screen.getByRole("button", { name: /gold theme/i }));
  expect(screen.getByTestId("moment-card-preview")).toHaveAttribute("data-theme", "gold");
});

test("no mini scrubber strip — the main player slider retunes instead", () => {
  openPopover();
  expect(screen.queryAllByTestId("scrub-bar")).toHaveLength(0);
});

test("seeking the main player while open retunes the shared moment", () => {
  openPopover();
  expect(screen.getByText("1:32")).toBeInTheDocument();
  act(() => seekCb?.(130));
  expect(screen.getByText("2:10")).toBeInTheDocument();
  expect(boundTarget.url).toContain("?t=130");
});

test("sharing fires confetti and uploads nothing", () => {
  const fetchSpy = jest.fn();
  global.fetch = fetchSpy as unknown as typeof fetch;
  openPopover();
  fireEvent.click(screen.getByRole("button", { name: /copy/i }));
  expect(screen.getByTestId("confetti-burst")).toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: /post on x/i }));
  expect(fetchSpy).not.toHaveBeenCalled();
});
