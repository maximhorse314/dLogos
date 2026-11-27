import { extractJsonObject, extractJsonArray, extractRefusalReason } from "../_extractJson";

describe("extractJsonObject", () => {
  it("returns null when no object", () => {
    expect(extractJsonObject("plain text")).toBeNull();
  });
  it("parses a clean object", () => {
    expect(extractJsonObject("{\"a\": 1}")).toEqual({ a: 1 });
  });
  it("finds an object embedded in prose", () => {
    expect(extractJsonObject("here you go: {\"x\": \"y\"} done")).toEqual({ x: "y" });
  });
  it("prefers the last balanced object that parses", () => {
    expect(extractJsonObject("first {\"a\": 1}, then {\"b\": 2}")).toEqual({ b: 2 });
  });
  it("handles strings with braces inside", () => {
    expect(extractJsonObject("{\"s\": \"a{b}c\"}")).toEqual({ s: "a{b}c" });
  });
});

describe("extractJsonArray", () => {
  it("parses a clean array", () => {
    expect(extractJsonArray("[1,2,3]")).toEqual([1, 2, 3]);
  });
  it("strips code fences", () => {
    expect(extractJsonArray("```json\n[1,2]\n```")).toEqual([1, 2]);
  });
  it("returns null on no array", () => {
    expect(extractJsonArray("nothing here")).toBeNull();
  });
});

describe("extractRefusalReason", () => {
  it("returns null on null input", () => {
    expect(extractRefusalReason(null)).toBeNull();
  });
  it("returns the first useful paragraph", () => {
    const txt = "I cannot generate that content because it would risk fabricating information about real people.\n\nPlease provide more context.";
    expect(extractRefusalReason(txt)).toMatch(/cannot generate/);
  });
  it("skips JSON-prefixed paragraphs", () => {
    const txt = "{\"foo\": \"bar\"}\n\nThe model refused due to safety guardrails on the request.";
    expect(extractRefusalReason(txt)).toMatch(/refused/);
  });
});
