import { z } from "zod";
import { getRowErrors, validateRows, findInvalidSections, isBlankRow } from "../validateRows";

const RowSchema = z.object({
  name: z.string().min(1),
  url: z.string().url(),
});

// Mirrors a real review row: a selector (enum) defaulted on every new row, plus
// content fields. Used to prove the enum value never makes a row look "started".
const RowWithSelector = z.object({
  type: z.enum(["statement", "question"]),
  title: z.string().min(1),
  description: z.string().optional(),
  featured: z.boolean().default(false),
});

describe("getRowErrors", () => {
  it("returns null for a valid row", () => {
    expect(getRowErrors(RowSchema, { name: "Jo", url: "https://e.com" })).toBeNull();
  });

  it("returns one message per invalid field", () => {
    const errs = getRowErrors(RowSchema, { name: "", url: "nope" });
    expect(errs).not.toBeNull();
    expect(errs!.name).toBeTruthy();
    expect(errs!.url).toBeTruthy();
  });

  it("strips internal markers (id/_tempId/_deleted) before validating", () => {
    expect(
      getRowErrors(RowSchema, { id: "x", _tempId: "t1", name: "Jo", url: "https://e.com" }),
    ).toBeNull();
  });

  it("treats soft-deleted rows as valid (they won't be written)", () => {
    expect(getRowErrors(RowSchema, { _deleted: true, name: "", url: "bad" })).toBeNull();
  });

  it("treats a fully-blank (unstarted) row as valid — no red on empty required fields", () => {
    expect(getRowErrors(RowSchema, { name: "", url: "" })).toBeNull();
    // A selector-only row (enum + default toggle set, no text) is still blank.
    expect(getRowErrors(RowWithSelector, { type: "statement", title: "", description: "", featured: false })).toBeNull();
  });

  it("validates once any content field is filled", () => {
    // url typed (even if invalid) → row is started → required name still flagged.
    const errs = getRowErrors(RowSchema, { name: "", url: "nope" });
    expect(errs?.name).toBeTruthy();
    expect(errs?.url).toBeTruthy();
    // title typed → required-field validation resumes for the selector row.
    expect(getRowErrors(RowWithSelector, { type: "question", title: "Hi", description: "" })).toBeNull();
  });
});

describe("isBlankRow", () => {
  it("is true when every content field is empty (selectors ignored)", () => {
    expect(isBlankRow(RowSchema, { name: "", url: "" })).toBe(true);
    expect(isBlankRow(RowWithSelector, { type: "statement", title: "", featured: false })).toBe(true);
  });
  it("is false once a content field has a value", () => {
    expect(isBlankRow(RowSchema, { name: "Jo", url: "" })).toBe(false);
    expect(isBlankRow(RowWithSelector, { type: "statement", title: "x" })).toBe(false);
  });
  it("returns false for a non-object schema (caller falls back to validating)", () => {
    expect(isBlankRow(z.string(), "anything")).toBe(false);
  });
});

describe("validateRows", () => {
  it("flags anyInvalid when at least one row fails", () => {
    const res = validateRows(RowSchema, [
      { name: "Jo", url: "https://e.com" },
      { name: "", url: "bad" },
    ]);
    expect(res.anyInvalid).toBe(true);
    expect(res.rowErrors[0]).toBeNull();
    expect(res.rowErrors[1]).not.toBeNull();
  });

  it("is valid when all rows pass", () => {
    expect(validateRows(RowSchema, [{ name: "Jo", url: "https://e.com" }]).anyInvalid).toBe(false);
  });
});

describe("findInvalidSections", () => {
  it("returns ids of sections with invalid rows; skips schema-less sections", () => {
    const invalid = findInvalidSections(
      [
        { id: "a", rowSchema: RowSchema },
        { id: "b", rowSchema: RowSchema },
        { id: "c" }, // no schema → skipped
      ],
      {
        a: [{ name: "Jo", url: "https://e.com" }],
        b: [{ name: "", url: "bad" }],
        c: [{ anything: true }],
      },
    );
    expect(invalid).toEqual(["b"]);
  });
});
