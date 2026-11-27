/**
 * The boost's checkout start (`useBoostCommit`'s `fetchClientSecret`, the call Stripe's provider
 * makes): a started checkout inserts the pending boost row, so it is a write for the exits
 * (`flowExit.ts`, `noteFlowWrite`); a refused or failed start writes nothing and marks nothing.
 */
import { act, renderHook } from "@testing-library/react";
import type { LiveShow, LiveSpeaker } from "@/lib/nominate/liveData";
import { useBoostCommit } from "../hooks/useBoostCommit";

const startBoostCheckoutAction = jest.fn();
jest.mock("../../_lib/moneyActions", () => ({
  startBoostCheckoutAction: (input: unknown) => startBoostCheckoutAction(input),
  boostStatusAction: jest.fn(),
}));
jest.mock("../islands/flowExit", () => ({ ...jest.requireActual("../islands/flowExit"), noteFlowWrite: jest.fn() }));
import { noteFlowWrite } from "../islands/flowExit";

const speaker = { key: "demis", slug: "demis-hassabis", profileId: "p-1", handle: null, name: "Demis Hassabis" } as unknown as LiveSpeaker;
const show = { key: "dwarkesh", slug: "dwarkesh", id: "pod-1", name: "Dwarkesh" } as unknown as LiveShow;

function mount() {
  return renderHook(() => useBoostCommit({ speaker, show, armed: true, amountCents: 2_500, displayName: null }));
}

beforeEach(() => jest.clearAllMocks());

describe("the flow's write mark", () => {
  it("is set once when the checkout starts (the pending row exists)", async () => {
    startBoostCheckoutAction.mockResolvedValue({ success: true, data: { boostId: "b-1", clientSecret: "cs_test_1" } });
    const { result } = mount();
    let secret = "";
    await act(async () => {
      secret = await result.current.checkoutOptions.fetchClientSecret();
    });
    expect(secret).toBe("cs_test_1");
    expect(startBoostCheckoutAction).toHaveBeenCalledWith(expect.objectContaining({ podcast: "dwarkesh", guest: "demis-hassabis", amountCents: 2_500 }));
    expect(result.current.status).toBe("ready");
    expect(noteFlowWrite).toHaveBeenCalledTimes(1);
  });

  it("is not set when the checkout is refused", async () => {
    startBoostCheckoutAction.mockResolvedValue({ success: false, data: null, error: "boosting_closed", message: "Boosting is closed here." });
    const { result } = mount();
    await act(async () => {
      await expect(result.current.checkoutOptions.fetchClientSecret()).rejects.toThrow("boosting_closed");
    });
    expect(result.current.status).toBe("unavailable");
    expect(result.current.error).toBe("Boosting is closed here.");
    expect(noteFlowWrite).not.toHaveBeenCalled();
  });

  it("is not set when the action fails outright", async () => {
    startBoostCheckoutAction.mockRejectedValue(new Error("network"));
    const { result } = mount();
    await act(async () => {
      await expect(result.current.checkoutOptions.fetchClientSecret()).rejects.toThrow();
    });
    expect(result.current.status).toBe("unavailable");
    expect(noteFlowWrite).not.toHaveBeenCalled();
  });
});
