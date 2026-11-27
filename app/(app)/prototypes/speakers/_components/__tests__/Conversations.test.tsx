import { fireEvent, render, screen } from "@testing-library/react";
import { buildPageModel } from "../../_lib/model";
import { youtubeWatchUrl } from "../../_lib/format";
import { ConversationsBody } from "../sections/Conversations";
import { ClipPlayer } from "../islands/ClipPlayer";

const STAGING = "https://nlwezarmekvpiyifvudk.supabase.co";
// An accessible name collapses whitespace, and real YouTube titles carry double spaces.
const named = (title: string) => title.replace(/\s+/g, " ").trim();

describe("ConversationsBody", () => {
  it("gives every clip and the featured episode a plain link out, beside the player", async () => {
    const model = buildPageModel("musk", { stream: "off" }, STAGING);
    render(await ConversationsBody({ model }));
    for (const clip of model.research.clips) {
      const hrefs = screen.getAllByRole("link", { name: named(clip.title) }).map((a) => a.getAttribute("href"));
      expect(hrefs).toContain(youtubeWatchUrl(clip.youtubeId, clip.startSec));
    }
    const featured = model.research.appearances[0];
    const featuredHrefs = screen.getAllByRole("link", { name: named(featured.title) }).map((a) => a.getAttribute("href"));
    expect(featuredHrefs).toContain(featured.url);
  });

  it("lists every appearance in the rail", async () => {
    const model = buildPageModel("hassabis", { stream: "off" }, STAGING);
    render(await ConversationsBody({ model }));
    expect(screen.getByRole("list", { name: "Recent appearances" }).children).toHaveLength(model.research.appearances.length);
  });
});

describe("ClipPlayer", () => {
  it("loads the player only when asked, from youtube-nocookie, at the given second", () => {
    render(<ClipPlayer youtubeId="abcdefghijk" startSec={95} title="A clip" thumbSrc={null} />);
    expect(document.querySelector("iframe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Play: A clip" }));
    expect(document.querySelector("iframe")?.getAttribute("src")).toBe(
      "https://www.youtube-nocookie.com/embed/abcdefghijk?autoplay=1&rel=0&start=95",
    );
  });
});
