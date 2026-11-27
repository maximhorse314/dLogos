import { isResendAlreadyExists } from "../services/resend/errors";

describe("isResendAlreadyExists", () => {
  it("matches a 409 status code", () => {
    expect(isResendAlreadyExists({ statusCode: 409, message: "nope" })).toBe(true);
  });
  it("matches an 'already exists' message without a status", () => {
    expect(isResendAlreadyExists({ message: "Contact already exists" })).toBe(true);
  });
  it("rejects unrelated errors and non-objects", () => {
    expect(isResendAlreadyExists({ statusCode: 500, message: "boom" })).toBe(false);
    expect(isResendAlreadyExists(null)).toBe(false);
  });
});
