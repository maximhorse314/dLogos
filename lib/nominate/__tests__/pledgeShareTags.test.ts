import { pledgeShareTags, withPledgeShareTags } from "../pledgeShareTags";

describe("pledgeShareTags", () => {
  it("resolves Lily Tang Williams by her X handle in any spelling", () => {
    // Her handle as prod stores it (profiles.x_handle "@lily4liberty"), with and without the @.
    for (const handle of ["lily4liberty", "@lily4liberty", "Lily4Liberty"]) {
      expect(pledgeShareTags(handle)).toEqual(["VoCommunism", "StopFedEd", "CatoInstitute"]);
    }
  });

  it("has nothing for anyone else", () => {
    expect(pledgeShareTags("saylor")).toEqual([]);
    expect(pledgeShareTags(null)).toEqual([]);
  });

  it("adds the causes after the fan's own tags, each handle once", () => {
    expect(withPledgeShareTags(["michaelmalice", "@catoinstitute"], "lily4liberty")).toEqual(["michaelmalice", "@catoinstitute", "VoCommunism", "StopFedEd"]);
    expect(withPledgeShareTags(["michaelmalice"], "saylor")).toEqual(["michaelmalice"]);
  });
});
