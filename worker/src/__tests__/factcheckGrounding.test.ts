import { validateClaims } from "../jobs/factcheck";

const allowed = new Set(["0:10:00", "1:00:00"]);

describe("validateClaims", () => {
  it("keeps well-formed claims and grounds hms to start_ms", () => {
    const out = validateClaims(
      { claims: [{ claim: "X said Y", verdict: "verified", explanation: "because", at_hms: "0:10:00", source_name: "Nature", source_url: "https://nature.com/x" }] },
      allowed,
      7_200_000
    );
    expect(out).toHaveLength(1);
    expect(out[0].start_ms).toBe(600_000);
  });
  it("nulls ungrounded timestamps instead of dropping the claim", () => {
    const out = validateClaims(
      { claims: [{ claim: "c", verdict: "disputed", explanation: "e", at_hms: "9:99:99" }] },
      allowed,
      7_200_000
    );
    expect(out[0].start_ms).toBeNull();
  });
  it("drops invalid verdicts, empty claims, and non-https sources", () => {
    const out = validateClaims(
      {
        claims: [
          { claim: "a", verdict: "true", explanation: "e" },
          { claim: "", verdict: "verified", explanation: "e" },
          { claim: "b", verdict: "context", explanation: "e", source_url: "javascript:alert(1)" },
        ],
      },
      allowed,
      7_200_000
    );
    expect(out).toHaveLength(1);
    expect(out[0].claim).toBe("b");
    expect(out[0].source_url).toBeNull();
  });
  it("caps at 8 claims", () => {
    const claims = Array.from({ length: 12 }, (_, i) => ({ claim: `c${i}`, verdict: "verified", explanation: "e" }));
    expect(validateClaims({ claims }, allowed, 1)).toHaveLength(8);
  });
});
