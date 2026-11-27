import { deriveSupporterType, SUPPORTER_TYPES } from "@/constants/resend";

const zero = { totalVotes: 0, totalBoosts: 0, totalComments: 0, totalQuestions: 0, totalTopics: 0, totalShares: 0 };

it("newsletter_subscriber when no actions", () => {
  expect(deriveSupporterType(zero)).toBe(SUPPORTER_TYPES.NEWSLETTER_SUBSCRIBER);
});
it("voter when only votes", () => {
  expect(deriveSupporterType({ ...zero, totalVotes: 3 })).toBe(SUPPORTER_TYPES.VOTER);
});
it("booster when only boosts", () => {
  expect(deriveSupporterType({ ...zero, totalBoosts: 1 })).toBe(SUPPORTER_TYPES.BOOSTER);
});
it("single non-vote actions map to their type", () => {
  expect(deriveSupporterType({ ...zero, totalQuestions: 1 })).toBe(SUPPORTER_TYPES.QUESTION_ASKER);
  expect(deriveSupporterType({ ...zero, totalTopics: 1 })).toBe(SUPPORTER_TYPES.TOPIC_SUGGESTER);
  expect(deriveSupporterType({ ...zero, totalComments: 1 })).toBe(SUPPORTER_TYPES.COMMENTER);
  expect(deriveSupporterType({ ...zero, totalShares: 1 })).toBe(SUPPORTER_TYPES.SHARER);
});
it("multi-action: highest-ranked wins — commenter beats voter", () => {
  expect(deriveSupporterType({ ...zero, totalVotes: 1, totalComments: 1 })).toBe(SUPPORTER_TYPES.COMMENTER);
});
it("multi-action: booster beats voter", () => {
  expect(deriveSupporterType({ ...zero, totalBoosts: 1, totalVotes: 2 })).toBe(SUPPORTER_TYPES.BOOSTER);
});
it("multi-action: sharer beats voter", () => {
  expect(deriveSupporterType({ ...zero, totalShares: 1, totalVotes: 1 })).toBe(SUPPORTER_TYPES.SHARER);
});
it("multi-action: question_asker beats commenter", () => {
  expect(deriveSupporterType({ ...zero, totalQuestions: 1, totalComments: 1 })).toBe(SUPPORTER_TYPES.QUESTION_ASKER);
});
