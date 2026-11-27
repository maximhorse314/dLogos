const action = jest.fn();
jest.mock("@/app/_shared/share/shareLinkActions", () => ({ getShareLinksAction: (...a: unknown[]) => action(...a) }));

import { __resetShareLinkClient, invalidateShareLinkCache, primeShareLink, readShareLink, requestShareLink } from "../shareLinkClient";

const A = { kind: "nomination" as const, podcast: "p1", profile: "g1" };
const B = { kind: "nomination" as const, podcast: "p1", profile: "g2" };
const KEY_A = "nomination~p1~g1";
const KEY_B = "nomination~p1~g2";
const LINK = { alias: "g-on-p", url: "https://dlogos.xyz/d/g-on-p", label: "dlogos.xyz/d/g-on-p" };

const answer = (links: Record<string, unknown>) => ({ success: true, data: { links }, error: null });

beforeEach(() => {
  __resetShareLinkClient();
  jest.useFakeTimers();
  action.mockReset();
  action.mockImplementation(async () => answer({ [KEY_A]: LINK, [KEY_B]: null }));
});
afterEach(() => jest.useRealTimers());

it("batches every request in the same tick into one action call", async () => {
  requestShareLink(A);
  requestShareLink(B);
  requestShareLink(A);
  await jest.runAllTimersAsync();
  expect(action).toHaveBeenCalledTimes(1);
  expect(action).toHaveBeenCalledWith({ keys: [KEY_A, KEY_B] });
  expect(readShareLink(KEY_A)).toEqual(LINK);
  expect(readShareLink(KEY_B)).toBeNull();
});

it("does not ask again while the answer is fresh", async () => {
  requestShareLink(A);
  await jest.runAllTimersAsync();
  requestShareLink(A);
  await jest.runAllTimersAsync();
  expect(action).toHaveBeenCalledTimes(1);
});

it("a failed read never throws and caches nothing, so the next render asks again", async () => {
  action.mockRejectedValueOnce(new Error("offline"));
  requestShareLink(A);
  await jest.runAllTimersAsync();
  expect(readShareLink(KEY_A)).toBeUndefined();

  action.mockResolvedValueOnce({ success: false, data: null, message: "x", error: "internal" });
  requestShareLink(B);
  await jest.runAllTimersAsync();
  expect(readShareLink(KEY_B)).toBeUndefined();
});

it("invalidate forgets everything, and the next ask reads again", async () => {
  primeShareLink(A, LINK);
  invalidateShareLinkCache();
  expect(readShareLink(KEY_A)).toBeUndefined();
  requestShareLink(A);
  await jest.runAllTimersAsync();
  expect(action).toHaveBeenCalledTimes(1);
});
