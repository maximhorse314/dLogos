import { matchesQuery } from "../search";

const saylor = { name: "Michael Saylor", handle: "saylor" };
const musk = { name: "Elon Musk", handle: "elonmusk" };
const trump = { name: "Donald J. Trump", handle: "realdonaldtrump" };
const lex = { name: "Lex Fridman", handle: "" };
const nunez = { name: "Héctor Núñez", handle: "" };

describe("matchesQuery", () => {
  it("keeps a person the query names", () => {
    expect(matchesQuery(saylor, "michael saylor")).toBe(true);
    expect(matchesQuery(saylor, "Saylor")).toBe(true);
    expect(matchesQuery(saylor, "mich")).toBe(true);
  });

  it("drops a person the query does not name (the ranking bug's random results)", () => {
    expect(matchesQuery(musk, "ana reyes")).toBe(false);
    expect(matchesQuery(musk, "zzqxj vlorpt")).toBe(false);
  });

  it("needs every word of the query, so a shared first name is not enough", () => {
    expect(matchesQuery({ name: "Michael Jordan", handle: "" }, "michael saylor")).toBe(false);
  });

  it("matches a handle, with or without the @", () => {
    expect(matchesQuery(saylor, "@saylor")).toBe(true);
    expect(matchesQuery(trump, "realdonaldtrump")).toBe(true);
  });

  it("matches a name typed as one word", () => {
    expect(matchesQuery(lex, "lexfridman")).toBe(true);
  });

  it("skips middle initials, titles and one-letter words", () => {
    expect(matchesQuery(trump, "donald trump")).toBe(true);
    expect(matchesQuery({ name: "Peter Attia", handle: "" }, "Dr. Peter Attia")).toBe(true);
  });

  it("ignores accents on either side", () => {
    expect(matchesQuery(nunez, "hector nunez")).toBe(true);
    expect(matchesQuery({ name: "Hector Nunez", handle: "" }, "Héctor")).toBe(true);
  });

  it("matches nothing for a query with no usable word", () => {
    expect(matchesQuery(saylor, "@")).toBe(false);
    expect(matchesQuery(saylor, "a")).toBe(false);
  });
});
