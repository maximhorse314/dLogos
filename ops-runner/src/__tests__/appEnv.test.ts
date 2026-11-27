import { applyAppEnv } from "../appEnv";

describe("applyAppEnv", () => {
  it("maps the droplet's Supabase URL to the app's name and turns web people search on", () => {
    const env = { SUPABASE_URL: "https://p.supabase.co" } as Record<string, string | undefined>;
    applyAppEnv(env);
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe("https://p.supabase.co");
    expect(env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED).toBe("true");
  });

  it("never overrides what the environment set", () => {
    const env = { SUPABASE_URL: "https://a", NEXT_PUBLIC_SUPABASE_URL: "https://b", NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED: "false" } as Record<string, string | undefined>;
    applyAppEnv(env);
    expect(env.NEXT_PUBLIC_SUPABASE_URL).toBe("https://b");
    expect(env.NEXT_PUBLIC_WEB_PEOPLE_SEARCH_ENABLED).toBe("false");
  });
});
