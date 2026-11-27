import { getSeedSection, SEED_SECTIONS } from "../seedSectionRegistry";

it("getSeedSection returns known sections and undefined for unknown", () => {
  expect(getSeedSection("why_this_matters")).toBe(SEED_SECTIONS.why_this_matters);
  expect(getSeedSection("topics_questions")).toBe(SEED_SECTIONS.topics_questions);
  expect(getSeedSection("nope")).toBeUndefined();
});
