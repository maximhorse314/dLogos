/** @jest-environment node */
// A browse card's counts and the closer's "N want this" never wait for the tickers (the activity feed over
// every card's shows and people, the page's slowest live read): two holes on two reads (live.tsx).
import { Fragment, isValidElement, type ReactElement, type ReactNode } from "react";
import { liveNominationNumbers, liveNominationVotes } from "../live";
import { liveNominationCounts } from "../../../lib/discovery";

jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("../../../lib/discovery", () => ({
  liveNominationCounts: jest.fn(async () => new Map([["jre-id:saylor-id", { votes: 950, votes7d: 3, votes30d: 9 }]])),
  // The ticker read never answers: nothing that shows only counts may wait for it.
  liveNominationActivity: jest.fn(() => new Promise(() => undefined)),
  livePodcastCounts: jest.fn(),
  liveSpeakerCounts: jest.fn(),
  liveTopicVotes: jest.fn(),
}));

const N = { podcastId: "jre-id", nomineeProfileId: "saylor-id", xHandle: "saylor", votes: 900, pledgeTotalCents: 0, boostTotalCents: 0 };

/** The first `<Suspense>`'s server component, rendered: what that hole streams. */
async function firstHole(node: ReactNode): Promise<ReactNode> {
  let boundary = node as ReactElement<{ children: ReactNode }>;
  if (boundary.type === Fragment) boundary = (boundary.props.children as ReactElement<{ children: ReactNode }>[])[0];
  const hole = boundary.props.children as ReactElement;
  return (hole.type as (props: unknown) => Promise<ReactNode>)(hole.props);
}

const within = <T,>(work: Promise<T>) => Promise.race([work, new Promise((resolve) => setTimeout(() => resolve("waited for the tickers"), 200))]);

it("the closer's count answers from the counts read alone", async () => {
  const out = (await within(firstHole(liveNominationVotes(N)))) as ReactElement<{ children: string }>;
  expect(out.props.children).toBe("950");
  expect(liveNominationCounts).toHaveBeenCalled();
});

it("a card's counts answer without the ticker read", async () => {
  const out = (await within(firstHole(liveNominationNumbers(N, { pledgingUi: false })))) as ReactElement<{ votes: number }>;
  expect(isValidElement(out)).toBe(true);
  expect(out.props.votes).toBe(950);
});
