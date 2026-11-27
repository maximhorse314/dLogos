import { guestNameFromTitle } from "../v3DataMappers";

test.each([
  ["33 Brutal Truths To Stop Wasting Your Potential - Alex Hormozi - #1117", "Alex Hormozi"],
  ["How UFC Star Ben Askren Cheated Death - #1116", null], // number-only tail
  ["The Collapse of American Politics - Ezra Klein - 1114", "Ezra Klein"],
  ["Dario Amodei on the future", null], // no dash segment
  ["Something — Jane Doe", "Jane Doe"],
])("guestNameFromTitle(%p) → %p", (title, expected) => {
  expect(guestNameFromTitle(title)).toBe(expected);
});
