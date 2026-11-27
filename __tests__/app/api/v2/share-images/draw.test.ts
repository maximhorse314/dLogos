/** @jest-environment node */
/**
 * POST /api/v2/share-images/draw: the one function that draws. Signed callers only; identities
 * only; answers 202 at once and draws in after().
 */
const afterCallbacks: Array<() => Promise<void>> = [];
jest.mock("next/server", () => ({ after: (cb: () => Promise<void>) => void afterCallbacks.push(cb) }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: () => ({}) }));
const drawShareImages = jest.fn(async (..._a: unknown[]) => []);
jest.mock("@/services/shareCards/draw/generate", () => ({ drawShareImages: (...a: unknown[]) => drawShareImages(...a) }));

import { POST } from "@/app/api/v2/share-images/draw/route";
import { DRAW_KEY_HEADER, drawKey } from "@/app/_shared/share/draws";

process.env.SUPABASE_SERVICE_ROLE_KEY = "secret";

const job = { request: { ref: { page: "nomination", ids: { podcast: "jre", person: "michael-saylor" } }, image: "nomination.default" } };
const post = (body: unknown, key: string | null = drawKey()) =>
  POST(new Request("http://localhost/api/v2/share-images/draw", { method: "POST", headers: key ? { [DRAW_KEY_HEADER]: key } : {}, body: JSON.stringify(body) }));

beforeEach(() => {
  afterCallbacks.length = 0;
  jest.clearAllMocks();
});

it("refuses an unsigned or wrongly signed request", async () => {
  expect((await post({ jobs: [job] }, null)).status).toBe(401);
  const wrong = await post({ jobs: [job] }, "0".repeat(64));
  expect(wrong.status).toBe(401);
  expect(await wrong.json()).toEqual({ success: false, data: null, message: "Not allowed.", error: "unauthorized" });
  expect(afterCallbacks).toHaveLength(0);
});

it("refuses anything but identities: an unknown entry, a page that is not one, facts", async () => {
  for (const bad of [
    { jobs: [{ request: { ...job.request, image: "nomination.nope" } }] },
    { jobs: [{ request: { ...job.request, ref: { page: "blog", ids: {} } } }] },
    { jobs: [] },
    { jobs: [{ request: { ...job.request, ref: { page: "nomination", ids: { podcast: "../../x" } } } }] },
  ]) {
    const res = await post(bad);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ success: false, error: "invalid_input" });
  }
});

it("answers 202 at once and draws the jobs after the response", async () => {
  const res = await post({ jobs: [job, { ...job, force: true }] });
  expect(res.status).toBe(202);
  expect(await res.json()).toEqual({ success: true, data: null, message: "Drawing.", error: null });
  expect(drawShareImages).not.toHaveBeenCalled();
  await afterCallbacks[0]();
  expect(drawShareImages.mock.calls[0][1]).toEqual({ jobs: [job, { ...job, force: true }] });
});
