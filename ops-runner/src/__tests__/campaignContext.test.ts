import { formatCampaignContext, CAMPAIGN_CONTEXT_PROMPT_KEYS } from "../campaigns/seeding/campaignContext";

const FULL_ROW = {
  "[AI] Topic Title": "A tax on software",
  "[AI] Why Now Hook": "Budget deadline June 15",
  "Conversation Angles": "Fiscal logic, jobs risk, AI bubble",
  "[AI] E1 News Evidence": "Newsom proposed a 7.25% SaaS tax",
  "[AI] E3 Public Evidence": "No Reddit threads found",
  "[AI] E5 Reference Evidence": "6 episodes mention him",
  "[AI] E6 Intent Evidence": "No recent media activity",
  "Demand Driver": "zeitgeist-reactive",
  "[AI] Window Close Note": "June 15, 2026",
  "[AI] Brand Risk Notes": "Nonpartisan analyst, low risk",
  "Risk / Sensitivity": "Low",
  "[AI] STP Analysis": "| Segment | Channel |\n| --- | --- |",
  // Operational/scoring noise that must never reach a prompt.
  "[AI] Heat Score": 2,
  "[AI] Predicted Performance": 42,
  Lifecycle: "Approved",
  "Run ID": "2026-05-16_202045",
  "Vote Count": 1,
};

describe("formatCampaignContext", () => {
  it("returns '' for a missing/empty row — the admin path has no Airtable record", () => {
    expect(formatCampaignContext(undefined, "nomination.why_this_matters")).toBe("");
    expect(formatCampaignContext(null, "nomination.why_this_matters")).toBe("");
    expect(formatCampaignContext({}, "nomination.why_this_matters")).toBe("");
  });

  // The whole point of per-section selection: irrelevant context costs tokens on every
  // generation and dilutes the instructions that do apply.
  it("gives why_this_matters the rationale fields and withholds reach/demand analysis", () => {
    const out = formatCampaignContext(FULL_ROW, "nomination.why_this_matters");
    expect(out).toContain("Why now:");
    expect(out).toContain("Conversation angles:");
    expect(out).toContain("News evidence:");
    expect(out).toContain("Timeliness window:");
    expect(out).not.toContain("Segments, channels");
    expect(out).not.toContain("Public demand signals");
  });

  it("gives topics_questions the angles + risk guardrails, and no demand evidence", () => {
    const out = formatCampaignContext(FULL_ROW, "nomination.topics_questions");
    expect(out).toContain("Conversation angles:");
    expect(out).toContain("Brand risk notes:");
    expect(out).toContain("Risk / sensitivity:");
    expect(out).not.toContain("Public demand signals");
    expect(out).not.toContain("Segments, channels");
    expect(out).not.toContain("News evidence");
  });

  it("gives embedded_media the evidence fields it is asked to go find", () => {
    const out = formatCampaignContext(FULL_ROW, "nomination.embedded_media");
    expect(out).toContain("News evidence:");
    expect(out).toContain("Public demand signals:");
    expect(out).toContain("Prior appearances / references:");
    expect(out).toContain("Intent signals:");
    expect(out).not.toContain("Segments, channels");
    expect(out).not.toContain("Conversation angles");
  });

  it("gives updates the dateable why-now fields only", () => {
    const out = formatCampaignContext(FULL_ROW, "nomination.updates");
    expect(out).toContain("Why now:");
    expect(out).toContain("News evidence:");
    expect(out).toContain("Timeliness window:");
    expect(out).not.toContain("Segments, channels");
    expect(out).not.toContain("Conversation angles");
  });

  // STP is who-to-reach-on-which-channel. That is a catalysts question and nothing else.
  it("gives the STP segment analysis to catalysts and to NO other section", () => {
    expect(formatCampaignContext(FULL_ROW, "nomination.catalysts")).toContain("Segments, channels");
    for (const k of CAMPAIGN_CONTEXT_PROMPT_KEYS.filter((k) => k !== "nomination.catalysts")) {
      expect(formatCampaignContext(FULL_ROW, k)).not.toContain("Segments, channels");
    }
  });

  it("gives campaign.liteOverview both the rationale AND the risk fields — the broadest of any prompt here", () => {
    const out = formatCampaignContext(FULL_ROW, "campaign.liteOverview");
    expect(out).toContain("Why now:");
    expect(out).toContain("Conversation angles:");
    expect(out).toContain("News evidence:");
    expect(out).toContain("Timeliness window:");
    expect(out).toContain("Brand risk notes:");
    expect(out).toContain("Risk / sensitivity:");
    expect(out).not.toContain("Public demand signals");
    expect(out).not.toContain("Segments, channels");
  });

  it("returns '' for prompts that take no campaign context (podcast/speaker surfaces)", () => {
    for (const k of ["podcast.description", "podcast.topics_questions", "speaker.bio", "speaker.embedded_media"] as const) {
      expect(formatCampaignContext(FULL_ROW, k)).toBe("");
    }
  });

  it("never leaks operational/scoring fields into any section", () => {
    for (const k of CAMPAIGN_CONTEXT_PROMPT_KEYS) {
      const out = formatCampaignContext(FULL_ROW, k);
      for (const noise of ["Heat Score", "Predicted Performance", "Approved", "2026-05-16_202045"]) {
        expect(out).not.toContain(noise);
      }
    }
  });

  it("ignores blank values and Airtable's empty sentinels", () => {
    expect(
      formatCampaignContext(
        { "[AI] Why Now Hook": "   ", "[AI] E1 News Evidence": "-", "Demand Driver": "n/a" },
        "nomination.updates",
      ),
    ).toBe("");
  });

  // Airtable returns arrays for multiple-select/lookup/rollup and numbers for formula
  // fields; dropping non-strings would silently omit the grounding we came for.
  it("coerces arrays and numbers instead of dropping them", () => {
    const out = formatCampaignContext(
      { "Demand Driver": ["zeitgeist-reactive", "evergreen"], "Risk / Sensitivity": 2 },
      "nomination.catalysts",
    );
    expect(out).toContain("Risk / sensitivity: 2");
    const upd = formatCampaignContext({ "Demand Driver": ["a", "b"] }, "nomination.updates");
    expect(upd).toBe("Demand driver: a, b");
  });

  it("drops nested objects inside an array (attachment/record payloads are noise)", () => {
    const out = formatCampaignContext(
      { "Demand Driver": [{ id: "recAbc" }, "evergreen", null] },
      "nomination.updates",
    );
    expect(out).toBe("Demand driver: evergreen");
  });

  it("puts a multi-line value in its own indented block", () => {
    const out = formatCampaignContext({ "[AI] STP Analysis": "| a | b |\n| c | d |" }, "nomination.catalysts");
    expect(out).toContain("Segments, channels and messaging angles:\n| a | b |");
  });

  it("truncates an oversized field and marks it", () => {
    const out = formatCampaignContext({ "[AI] STP Analysis": "x".repeat(5000) }, "nomination.catalysts");
    expect(out).toContain("[truncated]");
    expect(out.length).toBeLessThan(1500);
  });

  it("caps the whole block so it can't crowd out the task instructions", () => {
    const fields: Record<string, unknown> = {};
    for (const k of ["[AI] STP Analysis", "[AI] E3 Public Evidence", "[AI] E5 Reference Evidence", "Risk / Sensitivity"]) {
      fields[k] = "y".repeat(3000);
    }
    const out = formatCampaignContext(fields, "nomination.catalysts");
    expect(out.endsWith("… [truncated]")).toBe(true);
    expect(out.length).toBeLessThanOrEqual(6000 + "… [truncated]".length);
  });
});
