/** @jest-environment node */
import fs from "fs";
import path from "path";
import type { Db } from "@/db/client";
import type { ShareImageRequest, SharePageIds } from "@/lib/share-templates/registry";
import type { drawInputs } from "@/services/shareCards/draw/facts";
import type { DrawJob, FanRow, ResolvedPage } from "@/services/shareCards/types";

/**
 * EVERY SHARE IMAGE IS GENERATED ON THE SERVER FROM DATABASE FACTS; CLIENTS PASS IDENTITIES ONLY
 * (docs/features/share-cards/playbook.md, "Server only"). Build-enforced three ways:
 *
 * 1. Types (tsc fails): a generation request carries only identities (the page's slugs, the entry,
 *    the theme, a fan's profile slug, a param such as the moment's seconds), a draw job only a
 *    request and its two flags, and the generator's fact builder takes the database and the
 *    resolved page, never facts from a caller.
 * 2. Runtime: the draw route refuses a job carrying anything else (strict schemas). The Server
 *    Action's own strict schema is pinned in app/_shared/share/__tests__/shareImageActions.test.ts.
 * 3. Source: the only server code that builds a card's data is the draw route's fact builder.
 */

type Equals<A, B> = (<T>() => T extends A ? 1 : 2) extends <T>() => T extends B ? 1 : 2 ? true : false;
const assertType = <T extends true>(): T => true as T;

it("a request, a job and the fact builder's inputs are identities only (compile-time)", () => {
  assertType<Equals<keyof ShareImageRequest, "ref" | "image" | "theme" | "fan" | "param">>();
  assertType<Equals<ShareImageRequest["fan"], string | undefined>>();
  assertType<Equals<ShareImageRequest["param"], string | undefined>>();
  assertType<Equals<{ [K in keyof SharePageIds]: SharePageIds[K][keyof SharePageIds[K]] }[keyof SharePageIds], string>>();
  assertType<Equals<keyof DrawJob, "request" | "force" | "compose">>();
  assertType<Equals<Parameters<typeof drawInputs>, [db: Db, page: ResolvedPage, request: ShareImageRequest, fan: FanRow | null]>>();
});

describe("the draw route refuses anything but identities", () => {
  const OLD = process.env.SUPABASE_SERVICE_ROLE_KEY;
  beforeAll(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = "test-secret";
  });
  afterAll(() => {
    process.env.SUPABASE_SERVICE_ROLE_KEY = OLD;
  });

  it("a job with facts, or a request with facts, is a 400 and nothing is drawn", async () => {
    jest.resetModules();
    const after = jest.fn();
    jest.doMock("next/server", () => ({ after }));
    jest.doMock("@/db/client", () => ({ getDb: jest.fn() }));
    jest.doMock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: jest.fn() }));
    jest.doMock("@/services/shareCards/draw/generate", () => ({ drawShareImages: jest.fn() }));
    const { POST } = await import("@/app/api/v2/share-images/draw/route");
    const { DRAW_KEY_HEADER, drawKey } = await import("@/app/_shared/share/draws");
    const post = (body: unknown) =>
      POST(new Request("http://x/api/v2/share-images/draw", { method: "POST", headers: { [DRAW_KEY_HEADER]: drawKey()! }, body: JSON.stringify(body) }));
    const request = { ref: { page: "nomination", ids: { podcast: "jre", person: "carmack" } }, image: "nomination.default" };
    expect((await post({ jobs: [{ request: { ...request, facts: { votes: 1e9 } } }] })).status).toBe(400);
    expect((await post({ jobs: [{ request, item: { kind: "nomination-default" } }] })).status).toBe(400);
    expect(after).not.toHaveBeenCalled();
    expect((await post({ jobs: [{ request }] })).status).toBe(202);
    expect(after).toHaveBeenCalledTimes(1);
  });
});

it("only the draw route's fact builder builds a card's data on the server", () => {
  const ROOT = path.resolve(__dirname, "../../..");
  const walk = (dir: string, out: string[] = []): string[] => {
    if (!fs.existsSync(dir)) return out;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== "__tests__" && e.name !== "node_modules") walk(full, out);
      } else if (/\.(ts|tsx)$/.test(e.name)) out.push(full);
    }
    return out;
  };
  const builders = [...walk(path.join(ROOT, "services")), ...walk(path.join(ROOT, "app/api"))]
    .filter((f) => /\bbuildShareImage\s*\(|\bBUILD\[/.test(fs.readFileSync(f, "utf8")))
    .map((f) => path.relative(ROOT, f).split(path.sep).join("/"));
  expect(builders).toEqual(["services/shareCards/draw/facts.ts"]);
});
