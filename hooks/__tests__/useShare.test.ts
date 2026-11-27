import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { renderHook, act, waitFor } from "@testing-library/react";
import { shareLinkRefFor, useShare, type SharePlatform } from "@/hooks/useShare";

jest.mock("@/hooks/useShareLink", () => ({ useShareLink: jest.fn(() => null) }));
import { useShareLink } from "@/hooks/useShareLink";
jest.mock("@/utils/analytics", () => ({ captureEvent: jest.fn() }));
jest.mock("@/utils/userStorage", () => ({ getUserInfo: () => ({ id: "u1", email: "voter@x.com" }) }));
const recordShareAction = jest.fn(async (..._a: unknown[]) => ({ success: true, data: { recorded: true }, error: null }));
jest.mock("@/app/_shared/share/shareLinkActions", () => ({ recordShareAction: (...a: unknown[]) => recordShareAction(...a) }));
jest.mock("posthog-js", () => ({ __esModule: true, default: { get_distinct_id: () => "anon-xyz" } }));
import { captureEvent } from "@/utils/analytics";
import { RECORDED_SHARE_PLATFORMS } from "@/lib/urlAliases/shareLink";

const guest = { kind: "guest" as const, podcastId: "p1", nomineeSlug: "rh", nomineeXHandle: "@rh", nomineeName: "RH", voteCount: 3 };

describe("useShare (the chokepoint)", () => {
  let openSpy: jest.SpyInstance;
  beforeEach(() => {
    jest.clearAllMocks();
    openSpy = jest.spyOn(window, "open").mockImplementation(() => null);
    Object.assign(navigator, {
      clipboard: { writeText: jest.fn().mockResolvedValue(undefined) },
      share: jest.fn().mockResolvedValue(undefined),
    });
  });
  afterEach(() => openSpy.mockRestore());

  function setup(args: Partial<Parameters<typeof useShare>[0]> = {}) {
    return renderHook(() =>
      useShare({ target: guest, surface: "rally_step", url: "https://d/x", text: "hi", ...args }),
    );
  }

  it("opens the X intent, fires share_v1:guest_share, AND persists the DB row — all together", async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.share("x");
    });
    expect(openSpy).toHaveBeenCalledWith(expect.stringContaining("x.com/intent/post"), "_blank", "noopener,noreferrer");
    expect(captureEvent).toHaveBeenCalledWith(
      "share_v1:guest_share",
      expect.objectContaining({ podcast_id: "p1", nominee_x_handle: "@rh", vote_count: 3, platform: "x", surface: "rally_step" }),
    );
    expect(recordShareAction).toHaveBeenCalledWith(expect.objectContaining({ podcastId: "p1", nominee: "rh", platform: "x" }));
  });

  it("copies the URL, flips copied, and fires the event", async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.share("copy_link");
    });
    expect(navigator.clipboard.writeText).toHaveBeenCalledWith("https://d/x");
    expect(result.current.copied).toBe(true);
    expect(captureEvent).toHaveBeenCalledWith("share_v1:guest_share", expect.objectContaining({ platform: "copy_link" }));
  });

  it("does NOT fire the event (or DB write) when the native sheet is dismissed", async () => {
    (navigator.share as jest.Mock).mockRejectedValueOnce(Object.assign(new Error("x"), { name: "AbortError" }));
    const { result } = setup();
    await act(async () => {
      await result.current.share("native");
    });
    expect(captureEvent).not.toHaveBeenCalled();
    expect(recordShareAction).not.toHaveBeenCalled();
  });

  it("only guest shares write the DB row; podcast/profile/content do not", async () => {
    const cases = [
      [{ kind: "podcast" as const, podcastId: "p1" }, "share_v1:podcast_share"],
      [{ kind: "profile" as const, profileType: "speaker" as const, xHandle: "@s" }, "share_v1:profile_share"],
      [{ kind: "content" as const, contentType: "episode" }, "share_v1:content_share"],
    ] as const;
    for (const [target, eventName] of cases) {
      jest.clearAllMocks();
      const { result } = setup({ target });
      await act(async () => {
        await result.current.share("facebook");
      });
      expect(captureEvent).toHaveBeenCalledWith(eventName, expect.objectContaining({ platform: "facebook", surface: "rally_step" }));
      expect(recordShareAction).not.toHaveBeenCalled();
    }
  });

  it("records a download without opening anything or writing a nomination_shares row", async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.share("download", { card_kind: "nomination-default" });
    });
    expect(openSpy).not.toHaveBeenCalled();
    expect(captureEvent).toHaveBeenCalledWith(
      "share_v1:guest_share",
      expect.objectContaining({ platform: "download", card_kind: "nomination-default" }),
    );
    expect(recordShareAction).not.toHaveBeenCalled();
  });

  it("merges extra props into the event", async () => {
    const { result } = setup();
    await act(async () => {
      await result.current.share("whatsapp", { tone: "casual" });
    });
    expect(captureEvent).toHaveBeenCalledWith("share_v1:guest_share", expect.objectContaining({ tone: "casual" }));
  });

  it("resolves canNativeShare after mount", async () => {
    const { result } = setup();
    await waitFor(() => expect(result.current.canNativeShare).toBe(true));
  });

  it("reports no native sheet on the server render, so hydration matches", () => {
    function Probe() {
      const { canNativeShare } = useShare({ target: guest, surface: "rally_step", url: "https://d/x" });
      return createElement("output", null, String(canNativeShare));
    }
    expect(renderToString(createElement(Probe))).toBe("<output>false</output>");
  });

  it("reports no native sheet where navigator.share is missing", () => {
    Object.assign(navigator, { share: undefined });
    const { result } = setup();
    expect(result.current.canNativeShare).toBe(false);
  });

  it("keeps one share identity across renders but shares the latest args", async () => {
    const { result, rerender } = renderHook(
      (p: { url: string; text: string; surface: string }) => useShare({ target: guest, ...p }),
      { initialProps: { url: "https://d/old", text: "old", surface: "a" } },
    );
    const first = result.current.share;
    rerender({ url: "https://d/new", text: "new", surface: "b" });
    expect(result.current.share).toBe(first);
    await act(async () => {
      await first("x");
    });
    expect(openSpy).toHaveBeenCalledWith(
      `https://x.com/intent/post?text=${encodeURIComponent("new\n\nhttps://d/new")}`,
      "_blank",
      "noopener,noreferrer",
    );
    expect(captureEvent).toHaveBeenCalledWith("share_v1:guest_share", expect.objectContaining({ surface: "b" }));
  });

  it("drops copied back to false after two seconds", async () => {
    jest.useFakeTimers();
    try {
      const { result } = setup();
      await act(async () => {
        await result.current.share("copy_link");
      });
      expect(result.current.copied).toBe(true);
      act(() => {
        jest.advanceTimersByTime(2000);
      });
      expect(result.current.copied).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  describe("every platform: same action, same event", () => {
    const URL_ = "https://d/x";
    const TEXT = "hi";
    const TITLE = "T";
    const msg = encodeURIComponent(`${TEXT}\n\n${URL_}`);
    const u = encodeURIComponent(URL_);
    const opened: Partial<Record<SharePlatform, string>> = {
      x: `https://x.com/intent/post?text=${msg}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${u}`,
      whatsapp: `https://wa.me/?text=${msg}`,
      telegram: `https://t.me/share/url?url=${u}&text=${encodeURIComponent(TEXT)}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${u}`,
      threads: `https://www.threads.net/intent/post?text=${msg}`,
      reddit: `https://www.reddit.com/submit?url=${u}&title=${encodeURIComponent(TEXT)}`,
      instagram: "https://www.instagram.com/",
      messenger: `https://www.facebook.com/dialog/send?link=${u}&redirect_uri=${u}`,
    };
    const copiedText: Partial<Record<SharePlatform, string>> = {
      facebook: `${TEXT}\n\n${URL_}`,
      instagram: `${TEXT}\n\n${URL_}`,
      copy_link: URL_,
    };
    // email/text assign window.location.href. jsdom's Location is unforgeable (it cannot
    // be replaced or spied on) and it does not navigate, so the attempt is observed through
    // the "Not implemented: navigation" report it sends to console.error instead of the URL.
    const navigates: SharePlatform[] = ["email", "text"];
    const ALL: SharePlatform[] = [
      "x", "facebook", "whatsapp", "telegram", "text", "native", "copy_link",
      "instagram", "threads", "linkedin", "reddit", "email", "messenger", "download",
    ];

    let errSpy: jest.SpyInstance;
    beforeEach(() => {
      errSpy = jest.spyOn(console, "error").mockImplementation(() => {});
    });
    afterEach(() => errSpy.mockRestore());
    const navigationAttempted = () =>
      errSpy.mock.calls.flat().some((a) => String((a as Error)?.message ?? a).includes("Not implemented: navigation"));

    it.each(ALL)("%s", async (platform) => {
      const { result } = setup({ url: URL_, text: TEXT, title: TITLE });
      await act(async () => {
        await result.current.share(platform);
      });

      if (opened[platform]) {
        expect(openSpy).toHaveBeenCalledTimes(1);
        expect(openSpy).toHaveBeenCalledWith(opened[platform], "_blank", "noopener,noreferrer");
      } else {
        expect(openSpy).not.toHaveBeenCalled();
      }
      if (copiedText[platform]) {
        expect(navigator.clipboard.writeText).toHaveBeenCalledWith(copiedText[platform]);
      } else {
        expect(navigator.clipboard.writeText).not.toHaveBeenCalled();
      }
      expect(navigationAttempted()).toBe(navigates.includes(platform));
      if (platform === "native") {
        expect(navigator.share).toHaveBeenCalledWith({ title: TITLE, text: TEXT, url: URL_ });
      } else {
        expect(navigator.share).not.toHaveBeenCalled();
      }
      expect(result.current.copied).toBe(platform === "copy_link");

      expect(captureEvent).toHaveBeenCalledTimes(1);
      expect(captureEvent).toHaveBeenCalledWith("share_v1:guest_share", {
        podcast_id: "p1",
        nominee_slug: "rh",
        nominee_x_handle: "@rh",
        nominee_name: "RH",
        vote_count: 3,
        platform,
        surface: "rally_step",
        link_type: "full",
        signed_in: true,
      });

      // nomination_shares records only the platforms its CHECK admits; a download is not a share.
      if (!(RECORDED_SHARE_PLATFORMS as readonly string[]).includes(platform)) {
        expect(recordShareAction).not.toHaveBeenCalled();
      } else {
        await waitFor(() => expect(recordShareAction).toHaveBeenCalledTimes(1));
        expect(recordShareAction).toHaveBeenCalledWith({ podcastId: "p1", nominee: "rh", platform, sharerEmail: "voter@x.com", anonId: "anon-xyz" });
      }
    });
  });

  describe("the short link", () => {
    const NOM = "https://dlogos.xyz/podcasts/jre/guests/michael-saylor-62a357";
    const target = { kind: "guest" as const, podcastId: "pod-uuid", nomineeSlug: "michael-saylor-62a357", nomineeXHandle: "saylor" };

    afterEach(() => (useShareLink as jest.Mock).mockReturnValue(null));

    it("maps each target to the ref its link is stored under", () => {
      expect(shareLinkRefFor(target)).toEqual({ kind: "nomination", podcast: "pod-uuid", profile: "michael-saylor-62a357" });
      // A person is keyed by profile id or slug: an X handle alone has no share link.
      expect(shareLinkRefFor({ kind: "guest", podcastId: "p", nomineeXHandle: "@Saylor" })).toBeNull();
      expect(shareLinkRefFor({ kind: "guest", podcastId: "p", nomineeProfileId: "id-1", nomineeSlug: "s" })).toEqual({ kind: "nomination", podcast: "p", profile: "id-1" });
      expect(shareLinkRefFor({ kind: "podcast", podcastId: "p" })).toEqual({ kind: "podcast", podcast: "p" });
      expect(shareLinkRefFor({ kind: "profile", profileType: "speaker", profileSlug: "s" })).toEqual({ kind: "speaker", profile: "s" });
      expect(shareLinkRefFor({ kind: "profile", profileType: "fan", profileSlug: "x" })).toBeNull();
      expect(shareLinkRefFor({ kind: "content", contentType: "topic" })).toBeNull();
    });

    it("shares /d/<alias> with the query kept, and says so in the event", async () => {
      (useShareLink as jest.Mock).mockReturnValue({ alias: "michael-on-joe-rogan-experience", url: "", label: "" });
      const { result } = setup({ target, url: `${NOM}?ref=abc` });
      await act(async () => {
        await result.current.share("x");
      });
      expect(openSpy).toHaveBeenCalledWith(
        expect.stringContaining(encodeURIComponent("https://dlogos.xyz/d/michael-on-joe-rogan-experience?ref=abc")),
        "_blank",
        "noopener,noreferrer",
      );
      expect(captureEvent).toHaveBeenCalledWith("share_v1:guest_share", expect.objectContaining({ link_type: "short" }));
    });

    it("shares the page URL when no link is known", async () => {
      const { result } = setup({ target, url: NOM });
      await act(async () => {
        await result.current.share("copy_link");
      });
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith(NOM);
      expect(captureEvent).toHaveBeenCalledWith("share_v1:guest_share", expect.objectContaining({ link_type: "full" }));
    });

    it("records the link type on podcast shares too", async () => {
      (useShareLink as jest.Mock).mockReturnValue({ alias: "jre", url: "", label: "" });
      const { result } = setup({ target: { kind: "podcast", podcastId: "p1" }, url: "https://dlogos.xyz/podcasts/jre" });
      await act(async () => {
        await result.current.share("copy_link");
      });
      expect(navigator.clipboard.writeText).toHaveBeenCalledWith("https://dlogos.xyz/d/jre");
      expect(captureEvent).toHaveBeenCalledWith("share_v1:podcast_share", expect.objectContaining({ link_type: "short" }));
    });
  });
});
