import { generateShareMessage } from "../shareMessageUtils";
import type { Podcast } from "@/interfaces/podcast";
import type { VoteResult } from "../types";

const podcast = { slug: "trh", name: "The Joe Rogan Experience", host_x_handle: null } as unknown as Podcast;

const voteResult: VoteResult = {
  nominee: { id: "1", x_handle: "richardheartwin" },
  votesCount: 0,
};

const baseOptions = {
  podcast,
  voteResult,
  includeVoterCount: false,
  includeTopic: false,
  includeQuestion: false,
};

const comment = "he's the most based guy on crypto twitter";

describe("generateShareMessage — voter comment", () => {
  it("splices the comment into the opening line, by default, for every tone", () => {
    expect(generateShareMessage({ ...baseOptions, tone: "casual", comment })).toContain(
      `Just voted for @richardheartwin to appear on The Joe Rogan Experience — ${comment}!`
    );
    expect(generateShareMessage({ ...baseOptions, tone: "hype", comment })).toContain(
      `@richardheartwin on The Joe Rogan Experience would be LEGENDARY — ${comment}!`
    );
    expect(generateShareMessage({ ...baseOptions, tone: "thoughtful", comment })).toContain(
      `The insights would be incredible — ${comment}.`
    );
    expect(generateShareMessage({ ...baseOptions, tone: "rally", comment })).toContain(
      `I voted for @richardheartwin on The Joe Rogan Experience — ${comment}.`
    );
  });

  it("does not add a separate paragraph or quote block for the comment", () => {
    const message = generateShareMessage({ ...baseOptions, tone: "casual", comment });
    expect(message).not.toContain(`"${comment}"`);
    expect(message).not.toContain("\u{1F4A1}");
  });

  it("leaves the message unchanged when there is no comment", () => {
    const message = generateShareMessage({ ...baseOptions, tone: "casual" });
    expect(message).toContain("Just voted for @richardheartwin to appear on The Joe Rogan Experience!");
  });

  it("strips trailing punctuation from the comment before splicing it in", () => {
    const message = generateShareMessage({ ...baseOptions, tone: "casual", comment: "he's awesome!" });
    expect(message).toContain("The Joe Rogan Experience — he's awesome!");
    expect(message).not.toContain("he's awesome!!");
  });

  it("can be suppressed via includeWhyItMatters: false", () => {
    const message = generateShareMessage({ ...baseOptions, tone: "casual", comment, includeWhyItMatters: false });
    expect(message).toContain("Just voted for @richardheartwin to appear on The Joe Rogan Experience!");
    expect(message).not.toContain(comment);
  });
});
