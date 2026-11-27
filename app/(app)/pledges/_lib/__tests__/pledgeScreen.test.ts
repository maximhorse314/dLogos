/** @jest-environment node */
import { waitForPledgeConfirmation } from "../pledgeScreen";

const loadPledgeConfirmation = jest.fn();
jest.mock("../actions", () => ({
  loadPledgeConfirmation: (...a: unknown[]) => loadPledgeConfirmation(...a),
  loadPledgeDetail: jest.fn(),
}));
jest.mock("@/app/_shared/lib/fanAccessToken", () => ({ fanAccessToken: async () => "token" }));

const PODCAST = "podcast-1";
const PLEDGE = "pledge-1";
const answer = (data: unknown) => ({ success: true, data });

beforeEach(() => {
  jest.useFakeTimers();
  loadPledgeConfirmation.mockReset();
});
afterEach(() => jest.useRealTimers());

async function run() {
  const pending = waitForPledgeConfirmation(PODCAST, PLEDGE);
  await jest.runAllTimersAsync();
  return pending;
}

describe("waitForPledgeConfirmation", () => {
  it("looks until the webhook confirms, then returns the contract", async () => {
    loadPledgeConfirmation
      .mockResolvedValueOnce(answer({ kind: "waiting" }))
      .mockResolvedValueOnce(answer({ kind: "confirmed", pledge: { id: PLEDGE } }));
    expect(await run()).toEqual({ id: PLEDGE });
    expect(loadPledgeConfirmation).toHaveBeenCalledTimes(2);
    expect(loadPledgeConfirmation).toHaveBeenCalledWith("token", PODCAST, PLEDGE);
  });

  it("returns null at once on a failed pledge or a failed look", async () => {
    loadPledgeConfirmation.mockResolvedValueOnce(answer({ kind: "failed" }));
    expect(await run()).toBeNull();
    loadPledgeConfirmation.mockResolvedValueOnce({ success: false, data: null, error: "rate_limited" });
    expect(await run()).toBeNull();
    loadPledgeConfirmation.mockRejectedValueOnce(new Error("offline"));
    expect(await run()).toBeNull();
    expect(loadPledgeConfirmation).toHaveBeenCalledTimes(3);
  });

  it("gives up after 12 looks", async () => {
    loadPledgeConfirmation.mockResolvedValue(answer({ kind: "waiting" }));
    expect(await run()).toBeNull();
    expect(loadPledgeConfirmation).toHaveBeenCalledTimes(12);
  });
});
