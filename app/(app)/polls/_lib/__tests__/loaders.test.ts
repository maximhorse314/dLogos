/** @jest-environment node */
// /polls' live hole reads the board's counts by the board's rule, so it never waits for the board's
// read (a deploy-built read that, after a failed build, is read again per request).
import { loadBoardNumbers } from "../loaders";

const NUMBERS = { counts: { "poll-1": { votes: 3, options: { a: 3 } } }, votes: {} };

jest.mock("next/server", () => ({ connection: async () => undefined }));
jest.mock("@/app/_shared/lib/timing", () => ({ timedQuery: (_label: string, read: PromiseLike<unknown>) => Promise.resolve(read) }));
jest.mock("@/app/_shared/sections/polls/reads", () => ({
  // The board's read never answers: the live numbers must not need it.
  pollsBoardCached: () => new Promise(() => undefined),
  livePollBoardNumbers: async () => NUMBERS,
  livePollNumbers: async () => NUMBERS,
}));

it("the live numbers answer without the board's read", async () => {
  const late = new Promise((resolve) => setTimeout(() => resolve("waited for the board"), 200));
  await expect(Promise.race([loadBoardNumbers(), late])).resolves.toEqual(NUMBERS);
});
