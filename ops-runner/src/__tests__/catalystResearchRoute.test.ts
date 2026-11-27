import { validateCatalystResearchBody, catalystResearchDedupeKey } from "../http/routes/catalystResearch";

const P = "11111111-1111-1111-1111-111111111111";
const N = "22222222-2222-2222-2222-222222222222";

describe("validateCatalystResearchBody", () => {
  it("accepts two uuids", () => {
    expect(validateCatalystResearchBody({ podcast_id: P, nominee_profile_id: N })).toEqual({ podcast_id: P, nominee_profile_id: N });
  });
  it.each([{}, { podcast_id: P }, { podcast_id: "x", nominee_profile_id: N }, null])("rejects %p", (body) => {
    expect(validateCatalystResearchBody(body)).toEqual({ error: "podcast_id and nominee_profile_id must be uuids" });
  });
});

it("dedupes per nomination", () => {
  expect(catalystResearchDedupeKey({ podcast_id: P, nominee_profile_id: N })).toBe(`${P}:${N}`);
});
