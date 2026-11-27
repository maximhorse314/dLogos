import {
  detectTranscriptFormat,
  parseSrt,
  parseVtt,
  parseTranscriptJson,
  parseTranscript,
  type TranscriptSegment,
  feedSegmentsToStored,
} from "../podcastIndex/transcription/feedTranscript";

// ---------------------------------------------------------------------------
// Timestamp helpers — tested indirectly through parseSrt / parseVtt
// ---------------------------------------------------------------------------

describe("parseSrt", () => {
  it("parses a classic two-block SRT into segments", () => {
    const input = `1\n00:00:01,000 --> 00:00:04,500\nHello world\n\n2\n00:00:05,000 --> 00:00:08,000\nGoodbye world\n\n`;
    const result = parseSrt(input);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual<TranscriptSegment>({
      idx: 0,
      start_ms: 1000,
      end_ms: 4500,
      speaker: null,
      text: "Hello world",
    });
    expect(result[1]).toEqual<TranscriptSegment>({
      idx: 1,
      start_ms: 5000,
      end_ms: 8000,
      speaker: null,
      text: "Goodbye world",
    });
  });

  it("joins multi-line cue text with a space", () => {
    const input = `1\n00:00:01,000 --> 00:00:04,500\nLine one\nLine two\n\n`;
    const [seg] = parseSrt(input);
    expect(seg.text).toBe("Line one Line two");
  });

  it("skips blank/empty cues (no text after trimming)", () => {
    const input = `1\n00:00:01,000 --> 00:00:04,500\n\n\n2\n00:00:05,000 --> 00:00:08,000\nActual text\n\n`;
    const result = parseSrt(input);
    expect(result).toHaveLength(1);
    expect(result[0].idx).toBe(0); // idx re-numbered after filtering
    expect(result[0].text).toBe("Actual text");
  });

  it("assigns sequential idx starting at 0 regardless of SRT cue numbers", () => {
    const input = `42\n00:00:01,000 --> 00:00:04,500\nFirst\n\n99\n00:00:05,000 --> 00:00:08,000\nSecond\n\n`;
    const result = parseSrt(input);
    expect(result[0].idx).toBe(0);
    expect(result[1].idx).toBe(1);
  });

  it("extracts speaker prefix matching ^([A-Z][\\w .\\'']{1,30}):\\s", () => {
    const input = `1\n00:00:01,000 --> 00:00:04,500\nLex: Welcome back\n\n`;
    const [seg] = parseSrt(input);
    expect(seg.speaker).toBe("Lex");
    expect(seg.text).toBe("Welcome back");
  });

  it("extracts multi-word speaker prefix", () => {
    const input = `1\n00:00:01,000 --> 00:00:04,500\nElon Musk: This is interesting\n\n`;
    const [seg] = parseSrt(input);
    expect(seg.speaker).toBe("Elon Musk");
    expect(seg.text).toBe("This is interesting");
  });

  it("does not extract speaker prefix when name starts with lowercase", () => {
    const input = `1\n00:00:01,000 --> 00:00:04,500\nlowercase: not a speaker\n\n`;
    const [seg] = parseSrt(input);
    expect(seg.speaker).toBeNull();
    expect(seg.text).toBe("lowercase: not a speaker");
  });

  it("correctly parses h:m:s,ms timestamps (01:02:03,450)", () => {
    const input = `1\n01:02:03,450 --> 02:03:04,500\nDeep into the episode\n\n`;
    const [seg] = parseSrt(input);
    expect(seg.start_ms).toBe(1 * 3600000 + 2 * 60000 + 3 * 1000 + 450); // 3723450
    expect(seg.end_ms).toBe(2 * 3600000 + 3 * 60000 + 4 * 1000 + 500);  // 7384500
  });

  it("returns empty array for empty input", () => {
    expect(parseSrt("")).toEqual([]);
    expect(parseSrt("   \n\n  ")).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// parseVtt
// ---------------------------------------------------------------------------

describe("parseVtt", () => {
  it("parses a minimal WEBVTT file", () => {
    const input = `WEBVTT\n\n00:00:01.000 --> 00:00:04.500\nHello\n\n`;
    const result = parseVtt(input);
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject<Partial<TranscriptSegment>>({
      idx: 0,
      start_ms: 1000,
      end_ms: 4500,
      speaker: null,
      text: "Hello",
    });
  });

  it("uses dot separator for VTT timestamps (00:00:01.000)", () => {
    const input = `WEBVTT\n\n00:00:01.000 --> 00:00:04.500\nText\n\n`;
    const [seg] = parseVtt(input);
    expect(seg.start_ms).toBe(1000);
    expect(seg.end_ms).toBe(4500);
  });

  it("skips optional cue identifiers (numeric or string id lines before timestamp)", () => {
    const input = `WEBVTT\n\n1\n00:00:01.000 --> 00:00:04.500\nWith id\n\ncue-identifier\n00:00:05.000 --> 00:00:08.000\nString id\n\n`;
    const result = parseVtt(input);
    expect(result).toHaveLength(2);
    expect(result[0].text).toBe("With id");
    expect(result[1].text).toBe("String id");
  });

  it("extracts speaker from <v Speaker> voice tag", () => {
    const input = `WEBVTT\n\n00:00:01.000 --> 00:00:04.500\n<v Lex Fridman>Welcome everyone\n\n`;
    const [seg] = parseVtt(input);
    expect(seg.speaker).toBe("Lex Fridman");
    expect(seg.text).toBe("Welcome everyone");
  });

  it("extracts speaker from Name: text prefix", () => {
    const input = `WEBVTT\n\n00:00:01.000 --> 00:00:04.500\nLex: Welcome back\n\n`;
    const [seg] = parseVtt(input);
    expect(seg.speaker).toBe("Lex");
    expect(seg.text).toBe("Welcome back");
  });

  it("joins multi-line cue text with a space", () => {
    const input = `WEBVTT\n\n00:00:01.000 --> 00:00:04.500\nLine one\nLine two\n\n`;
    const [seg] = parseVtt(input);
    expect(seg.text).toBe("Line one Line two");
  });

  it("skips blank cues", () => {
    const input = `WEBVTT\n\n00:00:01.000 --> 00:00:04.500\n\n\n00:00:05.000 --> 00:00:08.000\nReal content\n\n`;
    const result = parseVtt(input);
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("Real content");
  });

  it("assigns sequential idx after filtering", () => {
    const input = `WEBVTT\n\n00:00:01.000 --> 00:00:04.500\n\n\n00:00:05.000 --> 00:00:08.000\nContent\n\n`;
    const result = parseVtt(input);
    expect(result[0].idx).toBe(0);
  });

  it("returns empty array for empty input", () => {
    expect(parseVtt("WEBVTT\n\n")).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// parseTranscriptJson
// ---------------------------------------------------------------------------

describe("parseTranscriptJson", () => {
  it("parses Podcasting-2.0 segments array with body key", () => {
    const input = JSON.stringify({
      segments: [
        { startTime: 1.0, endTime: 4.5, speaker: "Lex", body: "Hello" },
        { startTime: 5.0, endTime: 8.0, speaker: "Guest", body: "Hi there" },
      ],
    });
    const result = parseTranscriptJson(input);
    expect(result).toHaveLength(2);
    expect(result[0]).toEqual<TranscriptSegment>({
      idx: 0,
      start_ms: 1000,
      end_ms: 4500,
      speaker: "Lex",
      text: "Hello",
    });
    expect(result[1]).toEqual<TranscriptSegment>({
      idx: 1,
      start_ms: 5000,
      end_ms: 8000,
      speaker: "Guest",
      text: "Hi there",
    });
  });

  it("accepts text key as fallback for segment text", () => {
    const input = JSON.stringify({
      segments: [{ startTime: 1.0, endTime: 4.5, speaker: "Host", text: "Using text key" }],
    });
    const [seg] = parseTranscriptJson(input);
    expect(seg.text).toBe("Using text key");
  });

  it("accepts start/end (seconds) as fallback for startTime/endTime", () => {
    const input = JSON.stringify({
      segments: [{ start: 1.0, end: 4.5, body: "Start-end variant" }],
    });
    const [seg] = parseTranscriptJson(input);
    expect(seg.start_ms).toBe(1000);
    expect(seg.end_ms).toBe(4500);
  });

  it("sets speaker to null when not present", () => {
    const input = JSON.stringify({
      segments: [{ startTime: 1.0, endTime: 4.5, body: "No speaker" }],
    });
    const [seg] = parseTranscriptJson(input);
    expect(seg.speaker).toBeNull();
  });

  it("skips segments with empty text", () => {
    const input = JSON.stringify({
      segments: [
        { startTime: 1.0, endTime: 4.5, body: "" },
        { startTime: 5.0, endTime: 8.0, body: "Good" },
      ],
    });
    const result = parseTranscriptJson(input);
    expect(result).toHaveLength(1);
    expect(result[0].idx).toBe(0);
  });

  it("throws on unknown JSON shape (no segments array)", () => {
    expect(() => parseTranscriptJson(JSON.stringify({ foo: 1 }))).toThrow();
  });

  it("throws on totally invalid JSON", () => {
    expect(() => parseTranscriptJson("not json")).toThrow();
  });

  it("throws when segments is not an array", () => {
    expect(() => parseTranscriptJson(JSON.stringify({ segments: "oops" }))).toThrow();
  });

  it("sets end_ms to null when endTime is missing", () => {
    const input = JSON.stringify({
      segments: [{ startTime: 1.0, body: "No end" }],
    });
    const [seg] = parseTranscriptJson(input);
    expect(seg.end_ms).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// detectTranscriptFormat
// ---------------------------------------------------------------------------

describe("detectTranscriptFormat", () => {
  // MIME-based detection
  it("detects srt from mime containing 'srt'", () => {
    expect(detectTranscriptFormat("application/srt", "")).toBe("srt");
    expect(detectTranscriptFormat("text/srt", "1\n")).toBe("srt");
  });

  it("detects vtt from mime containing 'vtt'", () => {
    expect(detectTranscriptFormat("text/vtt", "")).toBe("vtt");
    expect(detectTranscriptFormat("text/webvtt", "WEBVTT")).toBe("vtt");
  });

  it("detects json from mime containing 'json'", () => {
    expect(detectTranscriptFormat("application/json", "")).toBe("json");
    expect(detectTranscriptFormat("text/json", "{}")).toBe("json");
  });

  // Content sniffing — null/unknown mime
  it("sniffs vtt from WEBVTT header when mime is null", () => {
    expect(detectTranscriptFormat(null, "WEBVTT\n\n00:00:01.000 --> 00:00:04.500\nHi")).toBe("vtt");
  });

  it("sniffs json from leading { when mime is null", () => {
    expect(detectTranscriptFormat(null, '{"segments":[]}')).toBe("json");
  });

  it("sniffs srt from --> with comma timestamps when mime is null", () => {
    expect(detectTranscriptFormat(null, "1\n00:00:01,000 --> 00:00:04,500\nHello")).toBe("srt");
  });

  it("returns null when format is undetectable", () => {
    expect(detectTranscriptFormat(null, "some random text")).toBeNull();
    expect(detectTranscriptFormat("text/plain", "no transcript here")).toBeNull();
  });

  it("falls back to sniffing when mime is unknown (not srt/vtt/json)", () => {
    expect(detectTranscriptFormat("application/octet-stream", "WEBVTT\n\n")).toBe("vtt");
  });
});

// ---------------------------------------------------------------------------
// parseTranscript (dispatch)
// ---------------------------------------------------------------------------

describe("parseTranscript", () => {
  it("dispatches to parseSrt for srt mime", () => {
    const content = `1\n00:00:01,000 --> 00:00:04,500\nHello\n\n`;
    const result = parseTranscript("application/srt", content);
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("Hello");
  });

  it("dispatches to parseVtt for vtt mime", () => {
    const content = `WEBVTT\n\n00:00:01.000 --> 00:00:04.500\nHi\n\n`;
    const result = parseTranscript("text/vtt", content);
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("Hi");
  });

  it("dispatches to parseTranscriptJson for json mime", () => {
    const content = JSON.stringify({
      segments: [{ startTime: 1.0, endTime: 4.5, body: "Hello" }],
    });
    const result = parseTranscript("application/json", content);
    expect(result).toHaveLength(1);
    expect(result[0].text).toBe("Hello");
  });

  it("throws 'Unknown transcript format' when format is undetectable", () => {
    expect(() => parseTranscript(null, "some random text")).toThrow("Unknown transcript format");
    expect(() => parseTranscript("text/plain", "no transcript here")).toThrow(
      "Unknown transcript format"
    );
  });

  it("auto-detects from content when mime is null", () => {
    const content = `WEBVTT\n\n00:00:01.000 --> 00:00:04.500\nSniffed\n\n`;
    const result = parseTranscript(null, content);
    expect(result[0].text).toBe("Sniffed");
  });
});

describe("real-world robustness", () => {
  it("parses CRLF-delimited SRT (Windows publishers)", () => {
    const srt = "1\r\n00:00:01,000 --> 00:00:04,500\r\nHello world\r\n\r\n2\r\n00:00:05,000 --> 00:00:08,000\r\nGoodbye\r\n";
    const segs = parseSrt(srt);
    expect(segs).toHaveLength(2);
    expect(segs[0]).toMatchObject({ start_ms: 1000, end_ms: 4500, text: "Hello world" });
    expect(segs[1].text).toBe("Goodbye");
  });
  it("parses CRLF-delimited VTT", () => {
    const vtt = "WEBVTT\r\n\r\n00:00:01.000 --> 00:00:04.500\r\nHello\r\n";
    expect(parseVtt(vtt)).toHaveLength(1);
  });
  it("strips closing </v> tags from voice-tag cues", () => {
    const vtt = "WEBVTT\n\n00:00:01.000 --> 00:00:04.500\n<v Lex>Welcome everyone</v>\n";
    const segs = parseVtt(vtt);
    expect(segs[0].speaker).toBe("Lex");
    expect(segs[0].text).toBe("Welcome everyone");
  });
});

describe("feedSegmentsToStored", () => {
  it("keeps the feed's speaker as the raw label and re-indexes contiguously", () => {
    expect(
      feedSegmentsToStored([
        { idx: 3, start_ms: 0, end_ms: 900, speaker: "Mike Israetel", text: "hi" },
        { idx: 7, start_ms: 900, end_ms: null, speaker: null, text: "there" },
      ]),
    ).toEqual([
      { idx: 0, start_ms: 0, end_ms: 900, speaker: "Mike Israetel", speaker_label: "Mike Israetel", text: "hi" },
      { idx: 1, start_ms: 900, end_ms: null, speaker: null, speaker_label: null, text: "there" },
    ]);
  });
});
