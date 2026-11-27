import { parseTimeParam, formatMs, parseClock } from "@/lib/episodes/time";

describe("parseTimeParam", () => {
  it("parses plain seconds", () => expect(parseTimeParam("5025")).toBe(5025));
  it("parses 1h24m30s", () => expect(parseTimeParam("1h24m30s")).toBe(5070));
  it("parses 90m", () => expect(parseTimeParam("90m")).toBe(5400));
  it("parses 45s", () => expect(parseTimeParam("45s")).toBe(45));
  it("parses '0' as 0 (not null)", () => expect(parseTimeParam("0")).toBe(0));
  it("rejects garbage", () => expect(parseTimeParam("abc")).toBeNull());
  it("rejects undefined", () => expect(parseTimeParam(undefined)).toBeNull());
});

describe("formatMs", () => {
  it("formats under an hour as m:ss", () => expect(formatMs(83_000)).toBe("1:23"));
  it("formats over an hour as h:mm:ss", () =>
    expect(formatMs(5_070_000)).toBe("1:24:30"));
  it("formats zero as 0:00", () => expect(formatMs(0)).toBe("0:00"));
});

describe("parseClock", () => {
  it("parses m:ss", () => expect(parseClock("1:23")).toBe(83_000));
  it("parses h:mm:ss", () => expect(parseClock("1:24:30")).toBe(5_070_000));
  it("round-trips formatMs", () => expect(parseClock(formatMs(6_363_000))).toBe(6_363_000));
  it("accepts minutes past an hour without the hour", () => expect(parseClock("95:00")).toBe(5_700_000));
  it("parses 0:00 as 0 (not null)", () => expect(parseClock("0:00")).toBe(0));
  it("rejects seconds over 59", () => expect(parseClock("1:75")).toBeNull());
  it("rejects plain numbers and garbage", () => {
    expect(parseClock("90")).toBeNull();
    expect(parseClock("1:2:3:4")).toBeNull();
    expect(parseClock("a:bc")).toBeNull();
  });
});
