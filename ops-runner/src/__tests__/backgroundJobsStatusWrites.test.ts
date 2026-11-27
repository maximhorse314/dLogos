jest.mock("../db", () => ({ getDb: jest.fn() }));
import { getDb } from "../db";
import { markRunning } from "../services/jobs/backgroundJobs";

// Status writes (markRunning/markSucceeded/markFailed) are the ONLY thing that
// drives a job to a terminal state. A transient DB blip on one of them used to
// strand the job until the next boot reaper. They retry a few times before
// giving up, so a brief blip self-heals and the client never hangs.
// (The SQL itself is covered on PGlite: pglite/backgroundJobs.pglite.ts.)
function dbWhoseUpdates(outcomes: Array<Error | null>) {
  let call = 0;
  const where = jest.fn(() => {
    const outcome = outcomes[Math.min(call++, outcomes.length - 1)];
    return outcome ? Promise.reject(outcome) : Promise.resolve([]);
  });
  const db = { update: jest.fn(() => ({ set: jest.fn(() => ({ where })) })) };
  (getDb as jest.Mock).mockResolvedValue(db);
  return where;
}

describe("background_jobs status writes — transient-failure retry", () => {
  beforeEach(() => jest.clearAllMocks());

  it("markRunning retries after a transient error and then succeeds", async () => {
    const where = dbWhoseUpdates([new Error("ETIMEDOUT"), null]);
    await expect(markRunning("j1")).resolves.toBeUndefined();
    expect(where).toHaveBeenCalledTimes(2);
  });

  it("markRunning throws after exhausting retries", async () => {
    const where = dbWhoseUpdates([new Error("db down")]);
    await expect(markRunning("j1")).rejects.toThrow(/db down/);
    expect(where.mock.calls.length).toBeGreaterThan(1);
  });
});
