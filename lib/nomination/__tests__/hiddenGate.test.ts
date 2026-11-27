import { shouldHidePage } from "../hiddenGate";

it("hides for non-admins when hidden", () => {
  expect(shouldHidePage({ hidden: true }, false)).toBe(true);
});
it("does not hide for admins", () => {
  expect(shouldHidePage({ hidden: true }, true)).toBe(false);
});
it("does not hide when not hidden", () => {
  expect(shouldHidePage({ hidden: false }, false)).toBe(false);
  expect(shouldHidePage(null, false)).toBe(false);
});
