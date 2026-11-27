/** @jest-environment node */
import jwt from "jsonwebtoken";
import { POST } from "@/app/api/v2/generate-jwt/route";

// `/api/v2/generate-jwt` signs only for the caller's identity cookie; the body names nobody.
const COOKIE_SECRET = "generate-jwt-cookie-secret";
const JWT_SECRET = "generate-jwt-supabase-secret-generate-jwt";
const MAYA = { profile_id: "11111111-1111-4111-8111-111111111111", email: "maya.chen@example.com" };

let ip = 0;
function request(body: unknown, cookie?: string): Request {
  return new Request("http://localhost:3000/api/v2/generate-jwt", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: "http://localhost:3000",
      "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
      "x-forwarded-for": `10.70.0.${++ip}`,
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify(body),
  });
}

const identityCookie = (identity: typeof MAYA) =>
  `dlogos_user=${jwt.sign({ ...identity, x_handle: null }, COOKIE_SECRET, { expiresIn: 3600 })}`;

const saved = { cookie: process.env.DLOGOS_USER_COOKIE_SECRET, jwt: process.env.SUPABASE_JWT_SECRET };
beforeAll(() => {
  process.env.DLOGOS_USER_COOKIE_SECRET = COOKIE_SECRET;
  process.env.SUPABASE_JWT_SECRET = JWT_SECRET;
});
afterAll(() => {
  process.env.DLOGOS_USER_COOKIE_SECRET = saved.cookie;
  process.env.SUPABASE_JWT_SECRET = saved.jwt;
});

describe("POST /api/v2/generate-jwt", () => {
  it("refuses a caller with no identity cookie, whatever address the body names", async () => {
    const res = await POST(request({ email: "victim@example.com", dynamic_user_id: "9b2f6a40-1c1e-4f7a-9b8e-3f1b2c3d4e5f" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ success: false, error: "not_signed_in", message: "Sign in to continue." });
  });

  it("refuses a forged identity cookie", async () => {
    const forged = `dlogos_user=${jwt.sign({ ...MAYA, x_handle: null }, "not-the-secret")}`;
    const res = await POST(request({}, forged));
    expect(res.status).toBe(401);
  });

  it("signs for the cookie's identity and ignores the address in the body", async () => {
    const res = await POST(request({ email: "victim@example.com", dynamic_user_id: "9b2f6a40-1c1e-4f7a-9b8e-3f1b2c3d4e5f" }, identityCookie(MAYA)));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    const claims = jwt.verify(body.data.access_token, JWT_SECRET) as Record<string, unknown>;
    expect(claims).toMatchObject({ email: MAYA.email, profile_id: MAYA.profile_id, role: "anon" });
    expect(claims).not.toHaveProperty("dynamic_user_id");
    expect((claims.exp as number) - Math.floor(Date.now() / 1000)).toBeGreaterThan(3500);
  });

  it("still answers only POST", async () => {
    const res = await POST(new Request("http://localhost:3000/api/v2/generate-jwt", { method: "GET", headers: { origin: "http://localhost:3000", "x-forwarded-for": "10.70.1.1" } }));
    expect(res.status).toBe(405);
  });
});
