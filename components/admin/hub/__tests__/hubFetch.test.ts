// components/admin/hub/__tests__/hubFetch.test.ts
import {
  hubFetch,
  HUB_FETCH_FAILED,
  HUB_FETCH_UNREACHABLE,
  HUB_NOT_ADMIN,
  HUB_SESSION_EXPIRED,
} from "@/components/admin/hub/data/hubFetch";
import { getFEAccessToken } from "@/utils/auth";

jest.mock("@/utils/auth", () => ({ getFEAccessToken: jest.fn(async () => "tok-123") }));

const fetchMock = jest.fn();
beforeEach(() => {
  fetchMock.mockReset();
  global.fetch = fetchMock as unknown as typeof fetch;
});

function envelope(body: unknown, ok = true, status = 200) {
  return { ok, status, json: async () => body } as unknown as Response;
}

describe("hubFetch", () => {
  it("sends the admin bearer token and returns the envelope's data", async () => {
    fetchMock.mockResolvedValue(envelope({ success: true, data: { stats: [] } }));
    const data = await hubFetch<{ stats: unknown[] }>("/api/v2/admin/hub/overview?kind=podcast");
    expect(data).toEqual({ stats: [] });
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v2/admin/hub/overview?kind=podcast");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer tok-123");
  });

  it("throws the route's user-facing message on a failed envelope", async () => {
    fetchMock.mockResolvedValue(
      envelope({ success: false, error: "read_failed", message: "Could not load this page's numbers." }, false, 500),
    );
    await expect(hubFetch("/api/v2/admin/hub/overview")).rejects.toThrow("Could not load this page's numbers.");
  });

  it("falls back to a generic message when a failure carries none", async () => {
    fetchMock.mockResolvedValue(envelope({ success: false, error: "bad_request" }, false, 400));
    await expect(hubFetch("/api/v2/admin/hub/notes")).rejects.toThrow(HUB_FETCH_FAILED);
  });

  // The admin gate answers 401/403 with its reason in the DEVELOPER half of the
  // envelope and no `message`, so without these three every dead session reached
  // the admin as "That did not go through." on every panel at once — which reads
  // as an outage and sends people to check the database.
  it("says the session expired on a 401, rather than the generic failure", async () => {
    fetchMock.mockResolvedValue(envelope({ success: false, error: "Authentication required" }, false, 401));
    await expect(hubFetch("/api/v2/admin/hub/overview")).rejects.toThrow(HUB_SESSION_EXPIRED);
  });

  it("says the account is not an admin on a 403", async () => {
    fetchMock.mockResolvedValue(envelope({ success: false, error: "Admin access required" }, false, 403));
    await expect(hubFetch("/api/v2/admin/hub/overview")).rejects.toThrow(HUB_NOT_ADMIN);
  });

  // No token and a rejected token are ONE cause, so they get one sentence.
  it("reports a missing session with the same sentence as a 401", async () => {
    (getFEAccessToken as jest.Mock).mockRejectedValueOnce(new Error("Authentication required: No valid session found"));
    await expect(hubFetch("/api/v2/admin/hub/notes")).rejects.toThrow(HUB_SESSION_EXPIRED);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("reports a network failure and a non-JSON body as unreachable, never as an empty result", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(hubFetch("/api/v2/admin/hub/notes")).rejects.toThrow(HUB_FETCH_UNREACHABLE);

    fetchMock.mockResolvedValue({
      ok: false,
      status: 502,
      json: async () => {
        throw new SyntaxError("Unexpected token <");
      },
    } as unknown as Response);
    await expect(hubFetch("/api/v2/admin/hub/notes")).rejects.toThrow(HUB_FETCH_UNREACHABLE);
  });

  it("leaves a FormData body without a JSON content-type, so the multipart boundary survives", async () => {
    fetchMock.mockResolvedValue(envelope({ success: true, data: { slot: 1 } }));
    const body = new FormData();
    body.append("file", new File(["x"], "c.jpg", { type: "image/jpeg" }));
    await hubFetch("/api/v2/admin/hub/uploads/1?kind=podcast", { method: "PUT", body });
    const headers = fetchMock.mock.calls[0][1].headers as Record<string, string>;
    expect(headers["Content-Type"]).toBeUndefined();
    expect(headers.Authorization).toBe("Bearer tok-123");
  });
});
