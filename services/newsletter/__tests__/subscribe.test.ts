/** @jest-environment node */
const create = jest.fn();
jest.mock("resend", () => ({ Resend: jest.fn().mockImplementation(() => ({ contacts: { create } })) }));
let demo = false;
jest.mock("@/mocks/demo/flags", () => ({ isDemoMode: () => demo }));

import type { Db } from "@/db/client";
import { subscribe } from "@/services/newsletter";

const db = {} as Db;

describe("subscribe", () => {
  const env = process.env.RESEND_API_KEY;
  beforeEach(() => {
    jest.clearAllMocks();
    demo = false;
    process.env.RESEND_API_KEY = "re_test";
  });
  afterAll(() => {
    if (env === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = env;
  });

  it("subscribes a new address to the Art of Dialogos audience", async () => {
    create.mockResolvedValue({ data: { id: "c1" }, error: null });
    expect(await subscribe(db, { email: "Fan@Example.com" })).toEqual({ alreadySubscribed: false, contactId: "c1" });
    expect(create).toHaveBeenCalledWith(expect.objectContaining({ email: "Fan@Example.com", unsubscribed: false, audienceId: expect.any(String) }));
  });

  it("answers an existing contact as already subscribed, not an error", async () => {
    create.mockResolvedValue({ data: null, error: { message: "Contact already exists" } });
    expect(await subscribe(db, { email: "fan@example.com" })).toEqual({ alreadySubscribed: true });
  });

  it("throws a Resend refusal or failure raw (callService reports it)", async () => {
    create.mockResolvedValue({ data: null, error: { name: "rate_limit_exceeded", message: "rate limited" } });
    await expect(subscribe(db, { email: "fan@example.com" })).rejects.toThrow("[newsletter] Resend refused the contact: rate_limit_exceeded");
    create.mockRejectedValue(new Error("socket hang up"));
    await expect(subscribe(db, { email: "fan@example.com" })).rejects.toThrow("socket hang up");
  });

  it("fails closed without an API key, and never reaches Resend in demo mode", async () => {
    delete process.env.RESEND_API_KEY;
    await expect(subscribe(db, { email: "fan@example.com" })).rejects.toThrow("RESEND_API_KEY is not set");
    demo = true;
    await expect(subscribe(db, { email: "fan@example.com" })).rejects.toMatchObject({ code: "unavailable" });
    expect(create).not.toHaveBeenCalled();
  });
});
