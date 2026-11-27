import { submitSupporterEvent } from "../client";

const body = {
  eventKey: "campaign.voted",
  sourceId: "sig-1",
  payload: {
    email: "a@b.com",
    occurredAt: "t",
    guest: { slug: "g", name: "G" },
    podcast: { slug: "p", name: "P" },
  },
} as any;

beforeEach(() => {
  process.env.OPS_RUNNER_URL = "http://ops.test";
  process.env.WORKER_API_KEY = "k";
});

it("POSTs to /resend/supporter-event and returns the data envelope", async () => {
  const fetchMock = jest.fn(async () => ({
    ok: true,
    status: 202,
    json: async () => ({
      success: true,
      error: null,
      data: { jobId: "j1", deduped: false },
    }),
  }));
  (global as any).fetch = fetchMock;
  const out = await submitSupporterEvent(body);
  expect(out).toEqual({ jobId: "j1", deduped: false });
  expect(fetchMock).toHaveBeenCalledWith(
    "http://ops.test/resend/supporter-event",
    expect.objectContaining({ method: "POST" }),
  );
});
