// The form's save, list and access rule run on PGlite (services/__tests__/pglite/panelForms.pglite.ts).
import { csvCell, panelResponsesCsv } from "@/services/podcasts/panelForms";
import { PODCAST_EVENTS, nextPodcastEvent, podcastEventAtPath, podcastEventFor } from "@/constants/podcastEvents";

const [PANEL, DEBATE] = PODCAST_EVENTS;

beforeEach(() => jest.spyOn(console, "error").mockImplementation(() => {}));
afterEach(() => jest.restoreAllMocks());

describe("panel responses CSV", () => {
  it("quotes commas, quotes and line breaks", () => {
    expect(csvCell("plain")).toBe("plain");
    expect(csvCell("a, b")).toBe("\"a, b\"");
    expect(csvCell("say \"hi\"")).toBe("\"say \"\"hi\"\"\"");
    expect(csvCell("line\nbreak")).toBe("\"line\nbreak\"");
    expect(csvCell(null)).toBe("");
  });

  it("neutralises what a spreadsheet would run as a formula", () => {
    expect(csvCell("=HYPERLINK(\"x\")")).toBe("\"'=HYPERLINK(\"\"x\"\")\"");
    expect(csvCell("+1")).toBe("'+1");
    expect(csvCell("-2")).toBe("'-2");
    expect(csvCell("@cmd")).toBe("'@cmd");
  });

  it("writes a header and one row per response with readable labels", () => {
    const csv = panelResponsesCsv([
      {
        id: "r1", name: "Ada, PhD", email: "ada@example.com", occupation: null, involvement: ["sponsor", "guest"],
        context: "Budget for Q1, \"science\" shows", question: "Q?", questionFor: "Joscha Bach", source: "widget", createdAt: "2026-10-09T01:30:00.000Z",
      },
    ]);
    const [header, row] = csv.replace(/^\uFEFF/, "").trim().split("\r\n");
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(header).toBe("Submitted (Pacific),Name,Email,What they do,Interested in,More context,Question,Question for,Sent from,Submitted (UTC)");
    expect(row).toBe("\"Oct 8, 2026, 6:30 PM\",\"Ada, PhD\",ada@example.com,,Sponsor the show; Be a guest,\"Budget for Q1, \"\"science\"\" shows\",Q?,Joscha Bach,Podcast page,2026-10-09T01:30:00.000Z");
  });
});

describe("podcast events", () => {
  const slug = PANEL.podcastSlugs[0];

  it("gives every event its own key, path and short link, and names only its own targets", () => {
    for (const key of ["formKey", "path", "shortPath"] as const) {
      expect(new Set(PODCAST_EVENTS.map((e) => e[key])).size).toBe(PODCAST_EVENTS.length);
    }
    for (const e of PODCAST_EVENTS) {
      expect(e.formKey).toMatch(/^[a-z0-9-]{1,64}$/);
      expect(e.path === "live" || e.path === `events/${e.formKey}`).toBe(true);
      expect(e.questionTargets.length).toBeGreaterThan(0);
      for (const t of e.questionTargets) expect(t.value.length).toBeLessThanOrEqual(80);
    }
  });

  it("finds an event by its show and path, and not another show's", () => {
    expect(podcastEventAtPath(slug, "live")).toBe(PANEL);
    expect(podcastEventAtPath(slug, `events/${DEBATE.formKey}`)).toBe(DEBATE);
    expect(podcastEventAtPath("the-joe-rogan-experience-684639a4", "live")).toBeNull();
    expect(podcastEventFor("the-joe-rogan-experience-684639a4", DEBATE.formKey)).toBeNull();
  });

  it("shows the panel until it is over, then the debate, then nothing", () => {
    expect(nextPodcastEvent(slug, new Date("2026-10-08T20:00:00Z"))).toBe(PANEL);
    expect(nextPodcastEvent(slug, new Date("2026-10-09T05:00:00Z"))).toBe(DEBATE);
    expect(nextPodcastEvent(slug, new Date("2026-10-13T00:00:00Z"))).toBeNull();
    expect(nextPodcastEvent("the-joe-rogan-experience-684639a4", new Date("2026-10-08T20:00:00Z"))).toBeNull();
  });
});
