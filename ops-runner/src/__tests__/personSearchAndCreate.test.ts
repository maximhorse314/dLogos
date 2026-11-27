jest.mock("@/services/webPeopleSearch", () => ({ mintPersonByName: jest.fn() }));
jest.mock("@/services/search", () => ({ indexPerson: jest.fn(async () => true) }));

import { AppError } from "@/lib/errors";
import { mintPersonByName } from "@/services/webPeopleSearch";
import { indexPerson } from "@/services/search";
import { runPersonSearchAndCreate } from "../queue/jobs/personSearchAndCreate";

const PERSON = { name: "Sam Altman", headline: "CEO of OpenAI", profiles: [], person_key: "k1" };
const minted = (create: object) => ({ search: { query: "sam altman", provider: "anthropic" }, person: PERSON, alternatives: [], create });

describe("runPersonSearchAndCreate", () => {
  beforeEach(() => jest.clearAllMocks());

  it("throws when the web search finds nobody", async () => {
    (mintPersonByName as jest.Mock).mockRejectedValue(new AppError("no_web_results"));
    await expect(runPersonSearchAndCreate("nobody")).rejects.toThrow('no web-search match for "nobody"');
  });

  it("mints the top-ranked result through the app's web people search (anthropic, campaign_ops) and indexes a new person", async () => {
    (mintPersonByName as jest.Mock).mockResolvedValue(minted({ created: true, profile: { id: "p1" } }));

    const result = await runPersonSearchAndCreate("Sam Altman");

    expect((mintPersonByName as jest.Mock).mock.calls[0][1]).toEqual({ name: "Sam Altman", force: undefined, provider: "anthropic", surface: "campaign_ops" });
    expect(result).toEqual({ created: true, profile: { id: "p1" }, matched_person_name: "Sam Altman" });
    expect(indexPerson).toHaveBeenCalledWith({ id: "p1" });
  });

  it("passes force through, and indexes nothing when the person already existed", async () => {
    (mintPersonByName as jest.Mock).mockResolvedValue(minted({ created: false, profile: { id: "p1" } }));

    await runPersonSearchAndCreate("Sam Altman", { force: true });

    expect((mintPersonByName as jest.Mock).mock.calls[0][1]).toEqual(expect.objectContaining({ force: true }));
    expect(indexPerson).not.toHaveBeenCalled();
  });
});
