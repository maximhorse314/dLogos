import { buildZodSchemaFromBindings } from "../buildZodSchema";
import type { Binding } from "../types";

const text: Binding = { token: "guestName", label: "G", type: "text", source: "manual", maxLength: 80 };
const num: Binding = { token: "voteCount", label: "V", type: "number", source: "manual" };
const img: Binding = { token: "img", label: "I", type: "image", source: "manual" };
const color: Binding = { token: "c", label: "C", type: "color", source: "manual" };
const requiredText: Binding = { token: "name", label: "N", type: "text", source: "manual", required: true };

describe("buildZodSchemaFromBindings", () => {
  it("accepts a well-typed props object", () => {
    const schema = buildZodSchemaFromBindings([text, num, img, color]);
    expect(() => schema.parse({
      guestName: "Michael Saylor",
      voteCount: 12847,
      img: "https://e/x.png",
      c: "#FFCC5F",
    })).not.toThrow();
  });

  it("coerces numeric strings to numbers", () => {
    const schema = buildZodSchemaFromBindings([num]);
    expect(schema.parse({ voteCount: "12847" }).voteCount).toBe(12847);
  });

  it("rejects javascript: URLs for image bindings", () => {
    const schema = buildZodSchemaFromBindings([img]);
    expect(() => schema.parse({ img: "javascript:alert(1)" })).toThrow();
  });

  it("rejects extra keys not in bindings", () => {
    const schema = buildZodSchemaFromBindings([text]);
    expect(() => schema.parse({ guestName: "X", surprise: "y" })).toThrow(/unrecognized/i);
  });

  it("enforces required", () => {
    const schema = buildZodSchemaFromBindings([requiredText]);
    expect(() => schema.parse({})).toThrow();
  });

  it("enforces maxLength for text", () => {
    const schema = buildZodSchemaFromBindings([text]);
    expect(() => schema.parse({ guestName: "a".repeat(81) })).toThrow(/too_big|maximum/i);
  });

  it("allows missing optional fields", () => {
    const schema = buildZodSchemaFromBindings([text]);
    expect(() => schema.parse({})).not.toThrow();
  });

  it("validates color format", () => {
    const schema = buildZodSchemaFromBindings([color]);
    expect(() => schema.parse({ c: "#FFCC5F" })).not.toThrow();
    expect(() => schema.parse({ c: "FFCC5F" })).toThrow();
    expect(() => schema.parse({ c: "red" })).toThrow();
  });

  it("optional image bindings accept empty string (for missing fan avatars)", () => {
    const schema = buildZodSchemaFromBindings([img]);
    expect(() => schema.parse({ img: "" })).not.toThrow();
  });

  it("required image bindings reject empty string", () => {
    const schema = buildZodSchemaFromBindings([{ ...img, required: true }]);
    expect(() => schema.parse({ img: "" })).toThrow();
  });
});
