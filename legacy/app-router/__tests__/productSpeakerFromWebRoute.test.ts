// Importing the route module transitively loads @/utils/apiSecurity (whose auth
// chain instantiates a Supabase client at module load), @/services/backendAuthService
// and @/services/nomineeProfileService (which pulls the Elasticsearch client at
// module load). We exercise the exported schema and the two pure helpers here,
// so stub the side-effecting imports out. Mirrors
// services/__tests__/fromWebSearchRoute.test.ts.
jest.mock("@/utils/apiSecurity", () => ({ withProductApi: jest.fn() }));
jest.mock("@/services/backendAuthService", () => ({
  createBackendServiceRoleClient: jest.fn(),
}));
jest.mock("@/services/nomineeProfileService", () => ({
  createProfileFromWebPerson: jest.fn(),
}));
jest.mock("@/services/webPeopleSearch", () => ({
  searchWebPeople: jest.fn(),
  WebSearchCapError: class WebSearchCapError extends Error {},
  WebSearchNotConfiguredError: class WebSearchNotConfiguredError extends Error {},
}));

import {
  BodySchema,
  selectPerson,
  toResponseData,
} from "@/app/api/v2/product/speakers/from-web/handler";
import type { NomineeProfile } from "@/services/nomineeProfileService";
import type { CachedWebPerson } from "@/services/webPeopleSearch/types";

const person = (name: string, key: string): CachedWebPerson => ({
  name,
  headline: `${name} headline`,
  profiles: [],
  person_key: key,
});

const profile = (over: Partial<NomineeProfile> = {}): NomineeProfile => ({
  id: "11111111-1111-1111-1111-111111111111",
  slug: "jane-doe-a1b2c3",
  first_name: "Jane",
  last_name: "Doe",
  x_handle: "@janedoe",
  bio: null,
  image_url: null,
  profile_type: "reserved",
  node_type: "kol",
  x_follower_count: null,
  ...over,
});

const SEARCH = {
  search_id: "123e4567-e89b-12d3-a456-426614174000",
  query: "jane doe",
  provider: "gemini",
  cached: false,
};

describe("product speakers/from-web BodySchema", () => {
  it("accepts a bare name and trims it", () => {
    const parsed = BodySchema.safeParse({ name: "  Jane Doe  " });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.name).toBe("Jane Doe");
      expect(parsed.data.person_key).toBeUndefined();
      expect(parsed.data.force).toBeUndefined();
    }
  });

  it("accepts person_key and force together", () => {
    const parsed = BodySchema.safeParse({
      name: "Jane Doe",
      person_key: "a".repeat(16),
      force: true,
    });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.person_key).toBe("a".repeat(16));
      expect(parsed.data.force).toBe(true);
    }
  });

  it("accepts a provider override and rejects an unknown provider", () => {
    const ok = BodySchema.safeParse({ name: "Jane Doe", provider: "anthropic" });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.provider).toBe("anthropic");
    expect(BodySchema.safeParse({ name: "Jane Doe", provider: "grok" }).success).toBe(false);
  });

  it("rejects a 1-char name and an 81-char name", () => {
    expect(BodySchema.safeParse({ name: "a" }).success).toBe(false);
    expect(BodySchema.safeParse({ name: "a".repeat(81) }).success).toBe(false);
  });

  it("rejects a missing name and a person_key below the 8-char floor", () => {
    expect(BodySchema.safeParse({}).success).toBe(false);
    expect(
      BodySchema.safeParse({ name: "Jane Doe", person_key: "a".repeat(7) }).success,
    ).toBe(false);
  });
});

describe("selectPerson", () => {
  it("returns null when the search found nobody", () => {
    expect(selectPerson([])).toBeNull();
  });

  it("takes the top result when no person_key is given, and reports the rest", () => {
    const people = [person("A", "k1"), person("B", "k2"), person("C", "k3")];
    const picked = selectPerson(people);
    expect(picked?.person.person_key).toBe("k1");
    expect(picked?.alternatives.map((p) => p.person_key)).toEqual(["k2", "k3"]);
  });

  it("honours an explicit person_key over rank", () => {
    const people = [person("A", "k1"), person("B", "k2"), person("C", "k3")];
    const picked = selectPerson(people, "k2");
    expect(picked?.person.person_key).toBe("k2");
    expect(picked?.alternatives.map((p) => p.person_key)).toEqual(["k1", "k3"]);
  });

  it("returns null for a person_key this search does not contain", () => {
    expect(selectPerson([person("A", "k1")], "nope")).toBeNull();
  });
});

describe("toResponseData", () => {
  const selected = person("Jane Doe", "k1");
  const alts = [person("Jane Doe", "k2")];

  it("reports a fresh row as created, with an absolute speaker URL", () => {
    const data = toResponseData(
      { created: true, profile: profile() },
      SEARCH,
      selected,
      alts,
    );
    expect(data.status).toBe("created");
    expect(data.url).toBe("https://dlogos.xyz/profiles/jane-doe-a1b2c3");
    expect(data.profile?.name).toBe("Jane Doe");
    expect(data.matches).toEqual([]);
  });

  it("reports a dedupe hit as existing, still with the URL", () => {
    const data = toResponseData(
      { created: false, profile: profile() },
      SEARCH,
      selected,
      alts,
    );
    expect(data.status).toBe("existing");
    expect(data.url).toBe("https://dlogos.xyz/profiles/jane-doe-a1b2c3");
  });

  // Load-bearing: a same-name match is NOT a resolved identity. Handing back a
  // URL there would attribute a real person's page to whoever was searched for.
  it("never returns a url on needs_review, but does return every candidate's own url", () => {
    const data = toResponseData(
      {
        created: false,
        profile: null,
        existing_candidates: [
          profile(),
          profile({ id: "22222222-2222-2222-2222-222222222222", slug: "jane-doe-ffffff" }),
        ],
      },
      SEARCH,
      selected,
      alts,
    );
    expect(data.status).toBe("needs_review");
    expect(data.url).toBeNull();
    expect(data.profile).toBeNull();
    expect(data.matches.map((m) => m.url)).toEqual([
      "https://dlogos.xyz/profiles/jane-doe-a1b2c3",
      "https://dlogos.xyz/profiles/jane-doe-ffffff",
    ]);
  });

  it("states which person was chosen and what was not, so a wrong pick is visible", () => {
    const data = toResponseData({ created: true, profile: profile() }, SEARCH, selected, alts);
    expect(data.search.selected.person_key).toBe("k1");
    expect(data.search.alternatives.map((a) => a.person_key)).toEqual(["k2"]);
    expect(data.search.search_id).toBe(SEARCH.search_id);
  });

  // profiles has no `name` column (g131) — an X-less, single-name person must
  // still render a name rather than "null".
  it("composes the display name from first/last and falls back to the slug", () => {
    const oneName = toResponseData(
      { created: true, profile: profile({ last_name: null, x_handle: null }) },
      SEARCH,
      selected,
      [],
    );
    expect(oneName.profile?.name).toBe("Jane");
    expect(oneName.profile?.x_handle).toBeNull();

    const noName = toResponseData(
      { created: true, profile: profile({ first_name: null, last_name: null }) },
      SEARCH,
      selected,
      [],
    );
    expect(noName.profile?.name).toBe("jane-doe-a1b2c3");
  });
});
