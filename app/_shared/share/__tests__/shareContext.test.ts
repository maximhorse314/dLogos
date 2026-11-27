/** @jest-environment jsdom */
import { contextShareTarget, contextShareUrl, type ShareContext } from "../shareContext";

/**
 * The link share sheet's URL is built on the page's CANONICAL URL — never
 * `window.location`, whose query string and path are wherever the visitor
 * happens to be (app-router-finalization F12). Ports
 * `components/podcast/v3/__tests__/shareModalEpisodeUrl.test.ts`.
 */

const episode: ShareContext = { type: "episode", title: "Ep", guestName: "Guest", date: "1/1", duration: "1:00" };
const POD = "https://dlogos.xyz/podcasts/my-pod";

test("an episode shared from the podcast page anchors to #episodes", () => {
  expect(contextShareUrl(episode, POD)).toBe(`${POD}#episodes`);
});

test("an episode shared from its own page is that page, without query or hash", () => {
  expect(contextShareUrl(episode, `${POD}/episodes/some-ep?t=754#x`)).toBe(`${POD}/episodes/some-ep`);
});

test("the window's location never leaks into the link", () => {
  window.history.pushState({}, "", "/podcasts/other?ref=abc");
  const claim: ShareContext = { type: "claim", claim: "c", agreeCount: 0, disagreeCount: 0 };
  expect(contextShareUrl(claim, POD)).toBe(`${POD}#featured`);
  expect(contextShareUrl({ type: "podcast" }, `${POD}?t=pd`)).toBe(POD);
});

test("a nominee links to its guest page; a poll to its own permalink", () => {
  const nominee: ShareContext = { type: "nominee", name: "A B", xHandle: "@ab", field: "f", voteCount: 1, rank: 1 };
  expect(contextShareUrl(nominee, POD)).toBe(`${POD}/guests/ab`);
  const poll: ShareContext = { type: "poll", question: "Q?", subjectName: "S", votesCount: 2, url: "https://dlogos.xyz/polls/q" };
  expect(contextShareUrl(poll, POD)).toBe("https://dlogos.xyz/polls/q");
});

test("targets match V3ShareModal's (so the share_v1:* event is unchanged)", () => {
  expect(contextShareTarget({ type: "podcast" }, "my-pod")).toEqual({ kind: "podcast", podcastId: "unknown", podcastSlug: "my-pod" });
  expect(contextShareTarget(episode)).toEqual({ kind: "content", contentType: "episode", title: "Ep" });
  expect(
    contextShareTarget({ type: "poll", question: "Q?", subjectName: "S", votesCount: 2, url: "u" }),
  ).toEqual({ kind: "content", contentType: "poll", title: "Q?" });
});
