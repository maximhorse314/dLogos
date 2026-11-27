import { isAppError } from "@/lib/errors";
import { DESCRIPTION_MAX, parseFeed, parseRssFeed } from "@/services/episodes/rssParser";

const RSS_FIXTURE = `<?xml version="1.0"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
     xmlns:podcast="https://podcastindex.org/namespace/1.0">
<channel>
  <title>Test Pod</title>
  <itunes:image href="https://img.example/channel.jpg"/>
  <item>
    <guid>ep-guid-1</guid>
    <title><![CDATA[Episode One: The & Test]]></title>
    <description><![CDATA[<p>Hello <b>world</b></p>]]></description>
    <pubDate>Tue, 02 Jun 2026 10:00:00 GMT</pubDate>
    <itunes:duration>1:02:03</itunes:duration>
    <enclosure url="https://audio.example/1.mp3" type="audio/mpeg"/>
    <link>https://show.example/1</link>
    <podcast:transcript url="https://t.example/ep1.srt" type="application/srt"/>
  </item>
  <item>
    <guid>ep-guid-2</guid>
    <title>Episode Two</title>
    <pubDate>Wed, 03 Jun 2026 10:00:00 GMT</pubDate>
    <itunes:duration>1800</itunes:duration>
  </item>
  <item>
    <guid>ep-guid-3</guid>
    <title>Episode Three</title>
    <pubDate>Thu, 04 Jun 2026 10:00:00 GMT</pubDate>
    <podcast:transcript url="https://t.example/ep3.html" type="text/html"/>
    <podcast:transcript url="https://t.example/ep3.json" type="application/json"/>
  </item>
</channel>
</rss>`;

describe("parseRssFeed", () => {
  it("parses items newest-first with cleaned fields", () => {
    const episodes = parseRssFeed(RSS_FIXTURE);
    expect(episodes).toHaveLength(3);
    expect(episodes[0].guid).toBe("ep-guid-3"); // newest first
    expect(episodes[2].title).toBe("Episode One: The & Test");
    expect(episodes[2].description).toBe("Hello world");
    expect(episodes[2].duration).toBe(3723);
    expect(episodes[2].audio_url).toBe("https://audio.example/1.mp3");
    expect(episodes[2].image_url).toBe("https://img.example/channel.jpg");
  });

  it("captures podcast:transcript url and mime from the RSS item", () => {
    const episodes = parseRssFeed(RSS_FIXTURE);
    // ep-guid-1 is at index 2 (oldest), has a single srt transcript tag
    expect(episodes[2].transcript_url).toBe("https://t.example/ep1.srt");
    expect(episodes[2].transcript_mime).toBe("application/srt");
  });

  it("prefers parseable transcript type (json/srt/vtt) over html when multiple tags exist", () => {
    const episodes = parseRssFeed(RSS_FIXTURE);
    // ep-guid-3 is at index 0 (newest): has html first, then json — should pick json
    expect(episodes[0].transcript_url).toBe("https://t.example/ep3.json");
    expect(episodes[0].transcript_mime).toBe("application/json");
  });

  it("returns undefined transcript fields when no transcript tag is present", () => {
    const episodes = parseRssFeed(RSS_FIXTURE);
    // ep-guid-2 has no transcript tag
    expect(episodes[1].transcript_url).toBeUndefined();
    expect(episodes[1].transcript_mime).toBeUndefined();
  });

  it("throws on non-feed XML", () => {
    expect(() => parseRssFeed("<html></html>")).toThrow();
  });
});

// A CDATA-wrapped <guid> is what Megaphone (and therefore a large share of the
// top US shows) actually publishes. The wrapper is NOT part of the identifier:
// every external system — Podchaser included — holds the bare value, so storing
// it verbatim makes episodes.guid unjoinable. See the sibling migration that
// normalises the rows written before this parser was fixed.
const CDATA_GUID_FIXTURE = `<?xml version="1.0"?>
<rss version="2.0"><channel>
  <title>Megaphone-style Pod</title>
  <item>
    <guid isPermaLink="false"><![CDATA[7c0a5244-a0db-11f1-bbe3-13e22537d5bb]]></guid>
    <title>Wrapped</title>
    <pubDate>Tue, 26 Aug 2026 10:00:00 GMT</pubDate>
  </item>
  <item>
    <guid>plain-guid</guid>
    <title>Unwrapped</title>
    <pubDate>Mon, 25 Aug 2026 10:00:00 GMT</pubDate>
  </item>
</channel></rss>`;

describe("parseRssFeed guid normalisation", () => {
  it("strips a CDATA wrapper from guid", () => {
    const episodes = parseRssFeed(CDATA_GUID_FIXTURE);
    const wrapped = episodes.find((e) => e.title === "Wrapped");
    expect(wrapped?.guid).toBe("7c0a5244-a0db-11f1-bbe3-13e22537d5bb");
    expect(wrapped?.guid).not.toContain("CDATA");
  });

  it("leaves a plain guid untouched", () => {
    const episodes = parseRssFeed(CDATA_GUID_FIXTURE);
    expect(episodes.find((e) => e.title === "Unwrapped")?.guid).toBe("plain-guid");
  });
});

// The index's view of the same parser (ported from ops-runner's podcastIndexParse.test.ts, whose
// parser this one replaced): push links, credits, the raw guid and the whole description.
const INDEX_RSS = `<?xml version="1.0"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd"
     xmlns:podcast="https://podcastindex.org/namespace/1.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
  <title>Test Pod</title>
  <atom:link rel="self" href="https://feeds.example/pod.xml"/>
  <atom:link rel="hub" href="https://hub.example/"/>
  <itunes:image href="https://img.example/channel.jpg"/>
  <item>
    <guid isPermaLink="false"><![CDATA[7c0a5244-a0db-11f1-bbe3-13e22537d5bb]]></guid>
    <title><![CDATA[#2401 - Jane Doe]]></title>
    <description><![CDATA[<p>Jane Doe is a <b>physicist</b>.</p>]]></description>
    <pubDate>Tue, 06 Oct 2026 17:00:00 GMT</pubDate>
    <itunes:duration>2:58:03</itunes:duration>
    <enclosure url="https://traffic.megaphone.fm/ABC.mp3" type="audio/mpeg"/>
    <link>https://show.example/2401</link>
    <podcast:person role="guest" href="https://x.com/janedoe">Jane Doe</podcast:person>
    <podcast:person role="host">Joe Rogan</podcast:person>
    <podcast:transcript url="https://t.example/2401.html" type="text/html"/>
    <podcast:transcript url="https://t.example/2401.vtt" type="text/vtt"/>
  </item>
  <item>
    <title>No guid here</title>
    <pubDate>Mon, 05 Oct 2026 17:00:00 GMT</pubDate>
  </item>
  <item>
    <guid>plain-guid</guid>
    <title>Older</title>
    <pubDate>Sun, 04 Oct 2026 17:00:00 GMT</pubDate>
    <itunes:duration>1800</itunes:duration>
  </item>
</channel>
</rss>`;

describe("parseFeed", () => {
  const feed = parseFeed(INDEX_RSS);

  it("reads the hub and self links", () => {
    expect(feed.hubUrl).toBe("https://hub.example/");
    expect(feed.selfUrl).toBe("https://feeds.example/pod.xml");
  });

  it("drops items with no guid and sorts newest first", () => {
    expect(feed.episodes.map((e) => e.guid)).toEqual(["7c0a5244-a0db-11f1-bbe3-13e22537d5bb", "plain-guid"]);
  });

  it("unwraps a CDATA guid and keeps the raw one", () => {
    expect(feed.episodes[0].rawGuid).toContain("CDATA");
  });

  it("cleans title and description, and parses duration, enclosure, date and the preferred transcript", () => {
    const e = feed.episodes[0];
    expect(e.title).toBe("#2401 - Jane Doe");
    expect(e.description).toBe("Jane Doe is a physicist.");
    expect(e.durationSeconds).toBe(10683);
    expect(e.audioUrl).toBe("https://traffic.megaphone.fm/ABC.mp3");
    expect(e.datePublished).toBe("2026-10-06T17:00:00.000Z");
    expect(e.transcriptUrl).toBe("https://t.example/2401.vtt");
    expect(e.imageUrl).toBe("https://img.example/channel.jpg");
  });

  it("reads podcast:person credits", () => {
    expect(feed.episodes[0].persons).toEqual([
      { name: "Jane Doe", role: "guest", href: "https://x.com/janedoe" },
      { name: "Joe Rogan", role: "host" },
    ]);
  });

  it("keeps the description whole up to the cap, in both views (the list cuts its own excerpt)", () => {
    const big = INDEX_RSS.replace("Jane Doe is a <b>physicist</b>.", "x".repeat(DESCRIPTION_MAX + 500));
    expect(parseFeed(big).episodes[0].description).toHaveLength(DESCRIPTION_MAX);
    expect(parseRssFeed(big)[0].description).toHaveLength(DESCRIPTION_MAX);
  });

  it("an HTML page is feed_unreadable", () => {
    const thrown = (f: () => unknown) => {
      try {
        f();
      } catch (e) {
        return e;
      }
      return null;
    };
    for (const e of [thrown(() => parseFeed("<html><body>Just a moment...</body></html>")), thrown(() => parseRssFeed("<html></html>"))]) {
      expect(isAppError(e) && e.code).toBe("feed_unreadable");
    }
  });
});
