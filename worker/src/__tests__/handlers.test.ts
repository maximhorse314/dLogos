// worker/src/__tests__/handlers.test.ts
jest.mock("../jobs/breakdown", () => ({ runBreakdownJob: jest.fn() }));
jest.mock("../jobs/factcheck", () => ({ runFactcheckJob: jest.fn() }));
import { HANDLERS } from "../handlers";

describe("worker handlers", () => {
  it("claims only breakdown and factcheck: transcription (P2) and speaker naming (P3) run in ops-runner", () => {
    expect(Object.keys(HANDLERS).sort()).toEqual(["breakdown", "factcheck"]);
  });
});
