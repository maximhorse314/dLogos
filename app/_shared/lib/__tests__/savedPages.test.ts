/** @jest-environment node */
import { topShowNewestEpisode, rankedNominations, rankedPodcasts, rankedSpeakers } from "@/app/_shared/lib/discovery";
import { readBlogIndex } from "@/app/(app)/blog/_lib/reads";
import { readPublicPolls } from "@/app/_shared/sections/polls/reads";
import { readPodcastGate } from "@/app/(app)/podcasts/[slug]/_lib/loaders";
import {
  pickSavedPage,
  SAMPLE,
  SAVED_PAGES,
  savedPagePath,
  topBlogPost,
  topEpisode,
  topLiveEvent,
  topNamedEvent,
  topNomination,
  topPodcast,
  topPoll,
  topProfile,
} from "../savedPages";

jest.mock("@/app/_shared/lib/discovery", () => ({
  rankedPodcasts: jest.fn(),
  rankedNominations: jest.fn(),
  rankedSpeakers: jest.fn(),
  topShowNewestEpisode: jest.fn(),
}));
jest.mock("@/app/(app)/blog/_lib/reads", () => ({ readBlogIndex: jest.fn() }));
jest.mock("@/app/_shared/sections/polls/reads", () => ({ readPublicPolls: jest.fn() }));
jest.mock("@/app/(app)/podcasts/[slug]/_lib/loaders", () => ({ readPodcastGate: jest.fn() }));
// Two named events (the older one first) and the live panel, each listing a production and a staging slug.
jest.mock("@/constants/podcastEvents", () => ({
  PODCAST_EVENTS: [
    { path: "events/older", podcastSlugs: ["show-prod", "show-staging"], endsAt: "2026-10-01T00:00:00Z" },
    { path: "live", podcastSlugs: ["show-prod", "show-staging"], endsAt: "2026-10-09T00:00:00Z" },
    { path: "events/newer", podcastSlugs: ["show-prod", "show-staging"], endsAt: "2026-10-12T00:00:00Z" },
  ],
}));

const podcasts = rankedPodcasts as jest.Mock;
const nominations = rankedNominations as jest.Mock;
const speakers = rankedSpeakers as jest.Mock;
const episodes = topShowNewestEpisode as jest.Mock;
const blog = readBlogIndex as jest.Mock;
const polls = readPublicPolls as jest.Mock;
const gate = readPodcastGate as jest.Mock;

const post = (slug: string) => ({ slug });
const poll = (slug: string, status: "open" | "decided") => ({ slug, status });
/** A database that has only these show slugs. */
const showsHere = (...slugs: string[]) => gate.mockImplementation(async (slug: string) => (slugs.includes(slug) ? { slug } : null));
const person = (slug: string | null, xHandle = "handle") => ({ id: "p", slug, xHandle, name: "N", imageUrl: null });
const nomination = (podcastSlug: string, nominee: ReturnType<typeof person>) => ({
  podcast: { id: "s", slug: podcastSlug, name: "S", imageUrl: null, categories: [] },
  nominee,
  votes: 10,
  firstVoteAt: null,
});

let warn: jest.SpyInstance;
beforeEach(() => {
  jest.clearAllMocks();
  warn = jest.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => warn.mockRestore());

describe("pickSavedPage", () => {
  it("returns the query's page, alone", async () => {
    await expect(pickSavedPage("/r/[slug]", async () => ({ slug: "top" }), { slug: SAMPLE })).resolves.toEqual([{ slug: "top" }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("falls back when the query finds nothing", async () => {
    await expect(pickSavedPage("/r/[slug]", async () => null, { slug: SAMPLE })).resolves.toEqual([{ slug: SAMPLE }]);
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it("falls back when the query throws", async () => {
    await expect(
      pickSavedPage("/r/[slug]", () => Promise.reject(new Error("connection refused")), { slug: SAMPLE }),
    ).resolves.toEqual([{ slug: SAMPLE }]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("the pick failed"), { error: "connection refused" });
  });

  it("falls back when the query outlasts the timeout", async () => {
    const never = () => new Promise<{ slug: string }>(() => {});
    await expect(pickSavedPage("/r/[slug]", never, { slug: SAMPLE }, 10)).resolves.toEqual([{ slug: SAMPLE }]);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("the pick failed"), { error: "no answer in 10 ms" });
  });

  it("builds the sample without asking, under SAVED_PAGES_FORCE_SAMPLE=1 (the build check)", async () => {
    const query = jest.fn(async () => ({ slug: "top" }));
    process.env.SAVED_PAGES_FORCE_SAMPLE = "1";
    try {
      await expect(pickSavedPage("/r/[slug]", query, { slug: SAMPLE })).resolves.toEqual([{ slug: SAMPLE }]);
    } finally {
      delete process.env.SAVED_PAGES_FORCE_SAMPLE;
    }
    expect(query).not.toHaveBeenCalled();
  });
});

describe("the picks", () => {
  it("the podcast is the show the all-time ranking puts first", async () => {
    podcasts.mockResolvedValue([{ slug: "top-show" }]);
    await expect(topPodcast()).resolves.toEqual({ slug: "top-show" });
    expect(podcasts).toHaveBeenCalledWith({ sort: "votes", limit: 1 });
  });

  it("the nomination is the first ranked pair with a show slug, keyed by the nominee's slug or handle", async () => {
    nominations.mockResolvedValue([nomination("", person("a")), nomination("show", person("nominee"))]);
    await expect(topNomination()).resolves.toEqual({ slug: "show", xHandle: "nominee" });
    expect(nominations).toHaveBeenCalledWith({ sort: "votes", limit: 5 });
    nominations.mockResolvedValue([nomination("show", person(null, "bare"))]);
    await expect(topNomination()).resolves.toEqual({ slug: "show", xHandle: "bare" });
  });

  it("the profile is the first ranked nominee with a slug", async () => {
    speakers.mockResolvedValue([{ slug: null }, { slug: "top-person" }]);
    await expect(topProfile()).resolves.toEqual({ slug: "top-person" });
    expect(speakers).toHaveBeenCalledWith({ sort: "votes", limit: 5 });
  });

  it("the episode is the newest episode of the first ranked show that has one", async () => {
    episodes.mockResolvedValue({ podcastSlug: "show", slug: "ep-1" });
    await expect(topEpisode()).resolves.toEqual({ slug: "show", episodeSlug: "ep-1" });
    // One read: the ranking's first five and the first of them with a dated episode.
    expect(episodes.mock.calls).toEqual([[{ sort: "votes", limit: 5 }]]);
  });

  it("the blog post is the newest published one (the index's first card)", async () => {
    blog.mockResolvedValue({ posts: [post("newest"), post("older")] });
    await expect(topBlogPost()).resolves.toEqual({ slug: "newest" });
    expect(blog).toHaveBeenCalledWith({ categorySlug: null, tagSlug: null, page: 1 });
  });

  it("the poll is the most-voted open one, else the most-voted decided one", async () => {
    polls.mockResolvedValue([poll("decided-top", "decided"), poll("open-top", "open"), poll("open-next", "open")]);
    await expect(topPoll()).resolves.toEqual({ slug: "open-top" });
    expect(polls).toHaveBeenCalledWith(20);
    polls.mockResolvedValue([poll("decided-top", "decided")]);
    await expect(topPoll()).resolves.toEqual({ slug: "decided-top" });
  });

  it("the event pages are the most recent event at their address, on the show slug this database has", async () => {
    showsHere("show-staging");
    await expect(topLiveEvent()).resolves.toEqual({ slug: "show-staging" });
    await expect(topNamedEvent()).resolves.toEqual({ slug: "show-staging", eventKey: "newer" });
    showsHere("show-prod");
    await expect(topNamedEvent()).resolves.toEqual({ slug: "show-prod", eventKey: "newer" });
    expect(gate).toHaveBeenLastCalledWith("show-prod");
  });

  it("an empty ranking, index or board, or no event show here, picks nothing", async () => {
    podcasts.mockResolvedValue([]);
    episodes.mockResolvedValue(null);
    nominations.mockResolvedValue([]);
    speakers.mockResolvedValue([]);
    blog.mockResolvedValue({ posts: [] });
    polls.mockResolvedValue([]);
    showsHere();
    await expect(topPodcast()).resolves.toBeNull();
    await expect(topNomination()).resolves.toBeNull();
    await expect(topProfile()).resolves.toBeNull();
    await expect(topEpisode()).resolves.toBeNull();
    await expect(topBlogPost()).resolves.toBeNull();
    await expect(topPoll()).resolves.toBeNull();
    await expect(topLiveEvent()).resolves.toBeNull();
    await expect(topNamedEvent()).resolves.toBeNull();
  });
});

describe("SAVED_PAGES", () => {
  it("every route builds exactly one page", async () => {
    podcasts.mockResolvedValue([{ id: "s", slug: "top-show" }]);
    nominations.mockResolvedValue([nomination("top-show", person("top-person"))]);
    speakers.mockResolvedValue([{ slug: "top-person" }]);
    episodes.mockResolvedValue({ podcastSlug: "top-show", slug: "newest" });
    blog.mockResolvedValue({ posts: [post("top-post")] });
    polls.mockResolvedValue([poll("top-poll", "open")]);
    showsHere("show-prod");
    for (const entry of Object.values(SAVED_PAGES)) {
      const params = await entry.params();
      expect(params).toHaveLength(1);
      expect(Object.keys(params[0]).sort()).toEqual(Array.from(entry.route.matchAll(/\[(\w+)\]/g), (m) => m[1]).sort());
    }
    await expect(SAVED_PAGES.podcast.params()).resolves.toEqual([{ slug: "top-show" }]);
    await expect(SAVED_PAGES.nomination.params()).resolves.toEqual([{ slug: "top-show", xHandle: "top-person" }]);
    await expect(SAVED_PAGES.profile.params()).resolves.toEqual([{ slug: "top-person" }]);
    await expect(SAVED_PAGES.episode.params()).resolves.toEqual([{ slug: "top-show", episodeSlug: "newest" }]);
    await expect(SAVED_PAGES.blogPost.params()).resolves.toEqual([{ slug: "top-post" }]);
    await expect(SAVED_PAGES.poll.params()).resolves.toEqual([{ slug: "top-poll" }]);
    await expect(SAVED_PAGES.liveEvent.params()).resolves.toEqual([{ slug: "show-prod" }]);
    await expect(SAVED_PAGES.namedEvent.params()).resolves.toEqual([{ slug: "show-prod", eventKey: "newer" }]);
    expect(warn).not.toHaveBeenCalled();
  });

  it("a failed pick builds the not-found sample, so the build still passes", async () => {
    for (const read of [podcasts, episodes, nominations, speakers, blog, polls, gate]) read.mockRejectedValue(new Error("db down"));
    await expect(SAVED_PAGES.podcast.params()).resolves.toEqual([{ slug: SAMPLE }]);
    await expect(SAVED_PAGES.nomination.params()).resolves.toEqual([{ slug: SAMPLE, xHandle: SAMPLE }]);
    await expect(SAVED_PAGES.profile.params()).resolves.toEqual([{ slug: SAMPLE }]);
    await expect(SAVED_PAGES.episode.params()).resolves.toEqual([{ slug: SAMPLE, episodeSlug: SAMPLE }]);
    await expect(SAVED_PAGES.blogPost.params()).resolves.toEqual([{ slug: SAMPLE }]);
    await expect(SAVED_PAGES.poll.params()).resolves.toEqual([{ slug: SAMPLE }]);
    await expect(SAVED_PAGES.liveEvent.params()).resolves.toEqual([{ slug: SAMPLE }]);
    await expect(SAVED_PAGES.namedEvent.params()).resolves.toEqual([{ slug: SAMPLE, eventKey: SAMPLE }]);
    expect(warn).toHaveBeenCalledTimes(8);
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("/polls/[slug]: the pick failed"), { error: "db down" });
  });

  it("a pick that finds nothing builds the not-found sample too", async () => {
    blog.mockResolvedValue({ posts: [] });
    polls.mockResolvedValue([]);
    showsHere();
    await expect(SAVED_PAGES.blogPost.params()).resolves.toEqual([{ slug: SAMPLE }]);
    await expect(SAVED_PAGES.poll.params()).resolves.toEqual([{ slug: SAMPLE }]);
    await expect(SAVED_PAGES.liveEvent.params()).resolves.toEqual([{ slug: SAMPLE }]);
    await expect(SAVED_PAGES.namedEvent.params()).resolves.toEqual([{ slug: SAMPLE, eventKey: SAMPLE }]);
    expect(warn).toHaveBeenCalledTimes(4);
  });

  it("a shared page is picked by query: only the per-viewer pledge screens name a fixed id", () => {
    const fixed = Object.entries(SAVED_PAGES).filter(([, entry]) => entry.kind !== "picked");
    expect(fixed.map(([key]) => key)).toEqual(["pledgeComplete", "pledgeUpdateCard"]);
    expect(fixed.every(([, entry]) => entry.kind === "viewer" && entry.route.startsWith("/pledges/[id]/"))).toBe(true);
  });
});

describe("savedPagePath", () => {
  it("fills the route's params, and gives no path for the not-found sample", () => {
    expect(savedPagePath(SAVED_PAGES.nomination.route, { slug: "jre", xHandle: "saylor-1" })).toBe("/podcasts/jre/guests/saylor-1");
    expect(savedPagePath(SAVED_PAGES.profile.route, { slug: "a b" })).toBe("/profiles/a%20b");
    expect(savedPagePath(SAVED_PAGES.nomination.route, { slug: SAMPLE, xHandle: SAMPLE })).toBeNull();
  });
});
