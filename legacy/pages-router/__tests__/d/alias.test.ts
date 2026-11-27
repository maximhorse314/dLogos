import { getServerSideProps } from "@/pages/pages/d/[alias]";
import { destinationFor, passthroughQuery } from "@/lib/urlAliases/destination";
import type { GetServerSidePropsContext } from "next";

jest.mock("@/services/backendAuthService", () => ({ createBackendServiceRoleClient: jest.fn() }));
import { createBackendServiceRoleClient } from "@/services/backendAuthService";
const mockClient = createBackendServiceRoleClient as jest.Mock;

/**
 * Lives under __tests__/ rather than beside the page: anything under pages/ with
 * a page extension IS a route (g148).
 *
 * The rules this pins: the destination is DERIVED from the row's current slugs
 * (a stored path would rot on a rename, which is the whole point of the alias),
 * a 307 never a 308 (these links are re-pointable), and every failure — unknown,
 * disabled, dangling — is a 404 rather than a redirect to a malformed path.
 */
describe("/d/[alias]", () => {
  const ROW = {
    entity_type: "nomination" as const,
    disabled: false,
    podcast: { slug: "the-joe-rogan-experience" },
    profile: { slug: "michael-saylor-b4c167", x_handle: "@saylor" },
  };

  function makeCtx(alias: string | undefined, query: Record<string, string | string[]> = {}) {
    const headers: Record<string, string> = {};
    return {
      params: alias === undefined ? {} : { alias },
      query: { ...(alias === undefined ? {} : { alias }), ...query },
      res: { setHeader: (k: string, v: string) => { headers[k] = v; } },
      headers,
    } as unknown as GetServerSidePropsContext & { headers: Record<string, string> };
  }

  function stubLookup(result: { data: unknown; error?: unknown }) {
    const eq = jest.fn();
    const client = {
      from: jest.fn(() => ({
        select: jest.fn(() => ({
          eq: (col: string, value: unknown) => {
            eq(col, value);
            return { maybeSingle: async () => ({ data: result.data, error: result.error ?? null }) };
          },
        })),
      })),
    };
    mockClient.mockReturnValue(client);
    return { eq };
  }

  beforeEach(() => jest.clearAllMocks());

  describe("destinationFor", () => {
    it("derives each kind from the row's own current slugs", () => {
      expect(destinationFor({ entity_type: "podcast", disabled: false, podcast: { slug: "jre" }, profile: null })).toBe("/podcasts/jre");
      expect(destinationFor({ entity_type: "speaker", disabled: false, podcast: null, profile: { slug: "saylor", x_handle: "@saylor" } })).toBe("/profiles/saylor");
      expect(destinationFor(ROW)).toBe("/podcasts/the-joe-rogan-experience/guests/michael-saylor-b4c167");
    });

    it("falls back to the handle only when a nomination's profile has no slug", () => {
      expect(
        destinationFor({ ...ROW, profile: { slug: null, x_handle: "@Saylor" } })
      ).toBe("/podcasts/the-joe-rogan-experience/guests/saylor");
    });

    it("answers null rather than a path with a hole in it", () => {
      // A malformed path looks like it worked; a 404 is visibly broken, which is
      // the honest report for a ref that resolved to nothing.
      expect(destinationFor({ ...ROW, podcast: null })).toBeNull();
      expect(destinationFor({ ...ROW, profile: { slug: null, x_handle: null } })).toBeNull();
      expect(destinationFor({ entity_type: "podcast", disabled: false, podcast: { slug: null }, profile: null })).toBeNull();
    });
  });

  describe("passthroughQuery", () => {
    it("keeps the visitor's params and drops the route's own alias segment", () => {
      expect(passthroughQuery({ alias: "jre", ref: "abc", utm_source: "x" })).toBe("ref=abc&utm_source=x");
    });
    it("keeps repeated params", () => {
      expect(passthroughQuery({ alias: "jre", tag: ["a", "b"] })).toBe("tag=a&tag=b");
    });
    it("is empty when the visitor sent nothing", () => {
      expect(passthroughQuery({ alias: "jre" })).toBe("");
    });
  });

  describe("getServerSideProps", () => {
    it("307s to the derived page and carries the query through", async () => {
      const { eq } = stubLookup({ data: ROW });
      const ctx = makeCtx("JRE-Saylor", { ref: "abc" });
      const result = await getServerSideProps(ctx);

      // Lowercased before the lookup: the table only ever holds lowercase.
      expect(eq).toHaveBeenCalledWith("alias", "jre-saylor");
      expect(result).toEqual({
        redirect: {
          destination: "/podcasts/the-joe-rogan-experience/guests/michael-saylor-b4c167?ref=abc",
          permanent: false,
        },
      });
    });

    it("caches for a minute, not for ever — an alias is re-pointable", async () => {
      stubLookup({ data: ROW });
      const ctx = makeCtx("jre");
      await getServerSideProps(ctx);
      expect(ctx.headers["Cache-Control"]).toBe("public, s-maxage=60, stale-while-revalidate=300");
    });

    /**
     * EVERY miss must send `no-store`. next.config.js's page catch-all stamps
     * `public, max-age=3600` on this route and Next only supplies a default when
     * the header is absent, so a 404 that sets nothing is cached for an hour —
     * an alias probed before it is created would keep 404ing after it went live.
     */
    it.each([
      ["an unknown alias", "nope", { data: null }],
      ["a disabled alias", "jre", { data: { ...ROW, disabled: true } }],
      ["a dangling ref", "jre", { data: { ...ROW, podcast: null } }],
      ["a failed lookup", "jre", { data: null, error: { message: "boom" } }],
    ])("404s %s with no-store, never the catch-all's hour cache", async (_label, alias, stub) => {
      stubLookup(stub as { data: unknown; error?: unknown });
      const ctx = makeCtx(alias);
      expect(await getServerSideProps(ctx)).toEqual({ notFound: true });
      expect(ctx.headers["Cache-Control"]).toBe("private, no-store, must-revalidate");
    });

    it("404s a blank alias with no-store and without touching the database", async () => {
      stubLookup({ data: ROW });
      const ctx = makeCtx(undefined);
      expect(await getServerSideProps(ctx)).toEqual({ notFound: true });
      expect(ctx.headers["Cache-Control"]).toBe("private, no-store, must-revalidate");
      expect(mockClient).not.toHaveBeenCalled();
    });
  });
});
