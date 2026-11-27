import { describeSeedError, seedErrorClipboardText, classifyOpsError } from "@/utils/seedErrors";

describe("describeSeedError (short, non-technical, admin-facing)", () => {
  it("flags out-of-credits with an actionable, jargon-free line", () => {
    const out = describeSeedError("Seeding failed. Please try again.", "anthropic: credit balance is too low");
    expect(out).toMatch(/out of credits/i);
    expect(out).not.toMatch(/anthropic|http|402/i); // no raw detail / jargon in the message
  });

  it("recognizes OpenAI insufficient_quota as out-of-credits", () => {
    expect(describeSeedError("x", "Error: 429 insufficient_quota")).toMatch(/out of credits/i);
  });

  it("treats a plain rate limit as 'busy', not out-of-credits", () => {
    const out = describeSeedError("x", "429 Too Many Requests");
    expect(out).toMatch(/busy/i);
    expect(out).not.toMatch(/out of credits/i);
  });

  it("points a worker 500 / WebSocket crash at a backend bug (escalate), not a retry", () => {
    const out = describeSeedError(
      "Seeding failed. Please try again.",
      "Node.js 20 detected without native WebSocket support",
    );
    expect(out).toMatch(/internal error/i);
    expect(out).toMatch(/engineer/i);
    expect(out).not.toMatch(/websocket|node\.js|500/i); // no jargon in the message
  });

  it("points unreachable / not-found / misconfig at connectivity (no codes, no jargon)", () => {
    expect(describeSeedError("x", "seeding endpoint not found (HTTP 404)")).toMatch(/can.t reach/i);
    expect(describeSeedError("x", "ops-runner request failed: fetch failed")).toMatch(/can.t reach/i);
    expect(describeSeedError("x", "not configured: set OPS_RUNNER_URL")).toMatch(/can.t reach/i);
    expect(describeSeedError("x", "invalid response from ops-runner (HTTP 502)")).toMatch(/can.t reach/i);
    expect(describeSeedError("x", "seeding endpoint not found (HTTP 404)")).not.toMatch(/404|endpoint/i);
  });

  it("flags timeouts as retryable", () => {
    expect(describeSeedError("Seeding timed out. Please try again.", "Seeding job timed out")).toMatch(/timed out/i);
  });

  it("falls back to a directional (not dead-end) message for unknown errors, detail hidden", () => {
    const out = describeSeedError("Something went wrong.", "Unknown section_id: foo");
    expect(out).toMatch(/engineer/i);
    expect(out).not.toMatch(/section_id|foo/i); // raw detail never shown in the message
  });

  it("flags an invalid LLM response (structured-output failure) as regenerate-able", () => {
    const out = describeSeedError(
      "Seeding failed. Please try again.",
      "Failed to produce valid structured output after 3 attempts: items.0.url: Invalid url",
    );
    expect(out).toMatch(/didn.t match|expected format|regenerat/i);
    expect(out).not.toMatch(/structured output|attempts|items\./i); // jargon hidden
  });

  it("flags an auth failure as 'not permitted'", () => {
    expect(describeSeedError("x", "Request failed: 401 Unauthorized")).toMatch(/not permitted/i);
    expect(describeSeedError("x", "anthropic: invalid api key")).toMatch(/not permitted/i);
  });

  it("flags a no-results generation as no-results (not a hard failure)", () => {
    expect(describeSeedError("x", "search returned no matches")).toMatch(/no results/i);
  });

  it("flags a unique-violation save as a conflict", () => {
    const out = describeSeedError(
      "Save failed",
      "1 operation(s) failed — nomination_catalysts upsert: duplicate key value violates unique constraint",
    );
    expect(out).toMatch(/already exists/i);
    expect(out).not.toMatch(/duplicate key|constraint/i); // jargon hidden
  });
});

describe("classifyOpsError (stable codes for both flows)", () => {
  it("returns the matching code", () => {
    expect(classifyOpsError("x", "429 Too Many Requests").code).toBe("RATE_LIMIT");
    expect(classifyOpsError("x", "401 Unauthorized").code).toBe("NOT_PERMITTED");
    expect(classifyOpsError("x", "insufficient_quota").code).toBe("OUT_OF_CREDITS");
    expect(classifyOpsError("x", "Failed to produce valid structured output").code).toBe("INVALID_LLM");
    expect(classifyOpsError("x", "duplicate key value violates unique constraint").code).toBe("CONFLICT");
    expect(classifyOpsError("x", "totally novel problem").code).toBe("UNKNOWN");
  });
});

describe("seedErrorClipboardText (full detail for engineers, via Copy)", () => {
  it("joins label + message + detail, dropping blanks", () => {
    expect(seedErrorClipboardText("Catalysts", "Seeding failed", "credit balance too low"))
      .toBe("Catalysts\nSeeding failed\ncredit balance too low");
    expect(seedErrorClipboardText("Catalysts", undefined, "")).toBe("Catalysts");
  });
});
