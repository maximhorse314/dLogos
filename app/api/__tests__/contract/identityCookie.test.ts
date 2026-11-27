/** @jest-environment node */
import { contractEnvironment } from "./battery";
import { callRoute, type RouteModule } from "@/__tests__/helpers/apiRoute";
import { getDemoStore } from "@/mocks/demo/store";
import { getSeededDemoClient } from "@/mocks/demo/appClient";
import { IDS } from "@/mocks/demo/fixtures/ids";
import { routeSecurity } from "@/lib/api/route";
import { signIdentityToken } from "@/services/auth";
import { identityCookies, readServerIdentity } from "@/utils/serverIdentity";

// `withApiSecurity` restores the identity cookie (`dlogos_user`) only for a verified Supabase user,
// never from our own API token, so a cookie cannot renew itself through `/api/v2/generate-jwt`.
contractEnvironment();

const MAYA = { id: IDS.voterMaya, email: "maya.chen@example.com", x_handle: "@mayabuilds" };
const MAYA_SUPABASE_ID = "5b000000-0000-4000-8000-000000000110";

// Postgres (PGlite) cannot load under jest: the profile `identityToRestore` reads by Supabase user
// (Drizzle, services/auth) answers from this stand-in. Its query runs on PGlite in authFlows.pglite.ts.
jest.mock("@/db/client", () => {
  const chain = { from: () => chain, where: () => chain, limit: async () => [{ id: "d3000000-0000-4000-8000-000000000110", email: "maya.chen@example.com", xHandle: "@mayabuilds" }] };
  return { getDb: async () => ({ select: () => chain }) };
});

let ip = 0;
const headers = (extra: Record<string, string>) => ({
  origin: "https://podcastshaper.com",
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0 Safari/537.36",
  "x-forwarded-for": `10.90.0.${++ip}`,
  ...extra,
});

/** A browser Supabase session's access token on the demo backend (`supabase.auth.getUser` resolves it). */
const supabaseSession = (sub: string, email: string) =>
  "demo-jwt." + Buffer.from(JSON.stringify({ sub, email })).toString("base64");
const cookieHeader = (profile: typeof MAYA) => identityCookies(profile)[0].split(";")[0];

async function authenticate(extra: Record<string, string>) {
  const security = await routeSecurity(new Request("http://127.0.0.1/api/v2/notifications", { method: "POST", headers: headers(extra) }), {
    requireAuth: true,
    allowedMethods: ["POST"],
  });
  if ("response" in security) throw new Error(`rejected: ${security.response.status}`);
  const identityCookie = security.headers.find(([name, value]) => name.toLowerCase() === "set-cookie" && value.startsWith("dlogos_user="));
  return { authType: security.authResult.authType, identityCookie: identityCookie?.[1] };
}

beforeEach(() => {
  getSeededDemoClient();
  getDemoStore().reset();
  const maya = getDemoStore().table("profiles").find((row) => row.id === MAYA.id)!;
  maya.supabase_user_id = MAYA_SUPABASE_ID;
});

describe("withApiSecurity: the identity cookie is restored only for a Supabase user", () => {
  it("gives a request with only our own API token no identity cookie", async () => {
    const token = signIdentityToken({ profile_id: MAYA.id, email: MAYA.email }, 3600);
    const result = await authenticate({ authorization: `Bearer ${token}` });

    expect(result.authType).toBe("email");
    expect(result.identityCookie).toBeUndefined();
  });

  it("restores the cookie for a Supabase session that has none", async () => {
    const result = await authenticate({ authorization: `Bearer ${supabaseSession(MAYA_SUPABASE_ID, MAYA.email)}` });

    expect(result.authType).toBe("supabase");
    const restored = readServerIdentity({ headers: { cookie: result.identityCookie!.split(";")[0] } });
    expect(restored).toEqual({ profile_id: MAYA.id, email: MAYA.email, x_handle: MAYA.x_handle });
  });

  it("leaves a valid cookie as it is, with a Supabase session or our own token", async () => {
    const cookie = cookieHeader(MAYA);
    const token = signIdentityToken({ profile_id: MAYA.id, email: MAYA.email }, 3600);

    expect(await authenticate({ authorization: `Bearer ${supabaseSession(MAYA_SUPABASE_ID, MAYA.email)}`, cookie })).toEqual({ authType: "supabase", identityCookie: undefined });
    expect(await authenticate({ authorization: `Bearer ${token}`, cookie })).toEqual({ authType: "email", identityCookie: undefined });
  });
});

describe("an email-only sign-up's cookie still mints a token the API accepts", () => {
  it("gets a token from the cookie the sign-in action set, and the API accepts both", async () => {
    // The sign-in itself is the `signInWithEmailOnly` action (app/_shared/auth/__tests__/actions.test.ts).
    const cookie = cookieHeader({ id: "5b000000-0000-4000-8000-0000000000f1", email: "first.time@example.com", x_handle: null } as unknown as typeof MAYA);
    expect(readServerIdentity({ headers: { cookie } })).toMatchObject({ email: "first.time@example.com" });

    const mint = await callRoute(require("@/app/api/v2/generate-jwt/route") as RouteModule, {
      method: "POST",
      path: "/api/v2/generate-jwt",
      headers: { "content-type": "application/json", cookie, ...headers({}) },
      body: "{}",
    });
    expect(mint.status).toBe(200);
    const token = JSON.parse(mint.body).data.access_token as string;

    expect(await authenticate({ authorization: `Bearer ${token}`, cookie })).toEqual({ authType: "email", identityCookie: undefined });
  });
});
