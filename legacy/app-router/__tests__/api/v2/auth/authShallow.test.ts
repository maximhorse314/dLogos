/** @jest-environment node */
import { contractEnvironment } from "./battery";
import { callRoute, type RouteModule } from "@/__tests__/helpers/apiRoute";
import { getDemoStore } from "@/mocks/demo/store";
import { getSeededDemoClient } from "@/mocks/demo/appClient";
import { EXISTING_ACCOUNT_MESSAGE } from "@/services/auth";

// The email-only sign-in through `/api/v2/auth` (demo backend): an address that already has a
// profile gets the email code and no identity; a new one gets its profile and identity cookie.
contractEnvironment();

let ip = 0;
async function shallow(email: string) {
  return callRoute(require("@/app/api/v2/auth/route") as RouteModule, {
    method: "POST",
    path: "/api/v2/auth",
    headers: { "content-type": "application/json", origin: "https://podcastshaper.com", "x-forwarded-for": `10.80.0.${++ip}` },
    body: JSON.stringify({ action: "shallow_login_email", email, first_name: "Eve", last_name: "Typed" }),
  });
}

beforeEach(() => {
  getSeededDemoClient();
  getDemoStore().reset();
});

const profilesWith = (email: string) =>
  getDemoStore().table("profiles").filter((row) => String(row.email ?? "").toLowerCase() === email.toLowerCase());

describe("POST /api/v2/auth shallow_login_email", () => {
  it("answers an existing account with the code step and sets no identity cookie", async () => {
    const before = profilesWith("maya.chen@example.com").map((row) => ({ ...row }));
    const res = await shallow("Maya.Chen@example.com");

    expect(res.status).toBe(200);
    expect(JSON.parse(res.body)).toEqual({ success: true, data: { code_sent: true, email: "maya.chen@example.com" }, message: EXISTING_ACCOUNT_MESSAGE });
    expect(res.headers["set-cookie"]).toBeUndefined();
    expect(profilesWith("maya.chen@example.com")).toEqual(before);
  });

  it("finds an existing address with an underscore literally, not as a wildcard", async () => {
    getDemoStore().table("profiles").push({ id: "a1b2c3d4-0000-4000-8000-000000000001", email: "fan_one@example.com", profile_type: "user" });
    expect(JSON.parse((await shallow("fan_one@example.com")).body).data).toEqual({ code_sent: true, email: "fan_one@example.com" });
    expect(JSON.parse((await shallow("fanxone@example.com")).body).data).toMatchObject({ email: "fanxone@example.com" });
  });

  it("creates a profile for a new email and issues its identity cookie", async () => {
    const res = await shallow("brand.new@example.com");

    expect(res.status).toBe(200);
    const body = JSON.parse(res.body);
    expect(body.success).toBe(true);
    expect(body.data).toMatchObject({ email: "brand.new@example.com", first_name: "Eve", last_name: "Typed" });
    expect(res.headers["set-cookie"]).toMatch(/dlogos_user=/);
    expect(profilesWith("brand.new@example.com")).toHaveLength(1);
  });
});
