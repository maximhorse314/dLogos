import { formatBulkVoteImport } from "@/utils/slackFormatters/bulkVoteImport";

const baseInput = {
  podcast: { name: "Dwarkesh Podcast", slug: "dwarkesh" },
  triggeredBy: "arnob@dlogos.xyz",
  source: "admin" as const,
  totalVotes: 100,
  succeeded: 95,
  failed: 5,
  topNominees: [
    { x_handle: "@realdonaldtrump", name: "Donald J. Trump", voteCount: 12 },
    { x_handle: "@elonmusk", name: "Elon Musk", voteCount: 8 },
    { x_handle: "@sama", name: null, voteCount: 3 },
  ],
  uniqueNominees: 3,
  warnings: [],
  baseUrl: "https://dlogos.xyz",
  importedAt: "2026-04-28T15:30:00Z",
};

describe("formatBulkVoteImport", () => {
  it("uses a bulk-import header (not the per-vote celebratory one)", () => {
    const { text, blocks } = formatBulkVoteImport(baseInput);
    expect(text).toContain("Bulk vote import");
    expect(blocks[0]).toMatchObject({
      type: "header",
      text: { text: expect.stringContaining("Bulk vote import") },
    });
  });

  it("includes podcast name and triggered-by in the first fields row", () => {
    const { blocks } = formatBulkVoteImport(baseInput);
    const firstRow = blocks[1] as any;
    expect(firstRow.fields[0].text).toBe("*Podcast:*\nDwarkesh Podcast");
    expect(firstRow.fields[1].text).toBe("*Triggered by:*\narnob@dlogos.xyz");
  });

  it("shows total / succeeded / failed counts", () => {
    const { blocks } = formatBulkVoteImport(baseInput);
    const statsRow = blocks[2] as any;
    expect(statsRow.fields).toEqual([
      { type: "mrkdwn", text: "*Total:*\n100" },
      { type: "mrkdwn", text: "*Succeeded:*\n95" },
      { type: "mrkdwn", text: "*Failed:*\n5" },
    ]);
  });

  it("renders top nominees with names and counts", () => {
    const { blocks } = formatBulkVoteImport(baseInput);
    const json = JSON.stringify(blocks);
    expect(json).toContain("Top nominees by votes added");
    expect(json).toContain("Donald J. Trump (realdonaldtrump) — 12");
    expect(json).toContain("Elon Musk (elonmusk) — 8");
    expect(json).toContain("(sama) — 3");
  });

  it("falls back to handle-only when nominee name is missing", () => {
    const { blocks } = formatBulkVoteImport({
      ...baseInput,
      topNominees: [{ x_handle: "@nobody", name: null, voteCount: 1 }],
    });
    const json = JSON.stringify(blocks);
    expect(json).toContain("(nobody) — 1");
    expect(json).not.toContain("null");
  });

  it("appends '+ N more' when uniqueNominees exceeds the visible top list", () => {
    const top10 = Array.from({ length: 10 }, (_, i) => ({
      x_handle: `@user${i}`,
      name: `User ${i}`,
      voteCount: 10 - i,
    }));
    const { blocks } = formatBulkVoteImport({
      ...baseInput,
      topNominees: top10,
      uniqueNominees: 23,
    });
    expect(JSON.stringify(blocks)).toContain("+ 13 more");
  });

  it("omits the '+ N more' line when uniqueNominees fits within the visible list", () => {
    const { blocks } = formatBulkVoteImport({
      ...baseInput,
      topNominees: baseInput.topNominees,
      uniqueNominees: 3,
    });
    expect(JSON.stringify(blocks)).not.toContain("more");
  });

  it("renders warnings as a dedicated section when present", () => {
    const { blocks } = formatBulkVoteImport({
      ...baseInput,
      warnings: ["Could only fetch 87 of 100 tweet timestamps"],
    });
    const json = JSON.stringify(blocks);
    expect(json).toContain("Warnings");
    expect(json).toContain("Could only fetch 87 of 100 tweet timestamps");
  });

  it("omits the warnings section when the list is empty", () => {
    const { blocks } = formatBulkVoteImport(baseInput);
    expect(JSON.stringify(blocks)).not.toContain("Warnings");
  });

  it("links to the podcast page using baseUrl + slug", () => {
    const { blocks } = formatBulkVoteImport(baseInput);
    expect(JSON.stringify(blocks)).toContain(
      "<https://dlogos.xyz/podcasts/dwarkesh|View Podcast>"
    );
  });

  it("labels the source distinctly for admin vs external_csv", () => {
    const adminMsg = formatBulkVoteImport(baseInput);
    const externalMsg = formatBulkVoteImport({
      ...baseInput,
      source: "external_csv",
      triggeredBy: "External CSV upload",
    });
    expect(JSON.stringify(adminMsg.blocks)).toContain("Admin");
    expect(JSON.stringify(externalMsg.blocks)).toContain("External");
  });

  it("ends with a context block and a divider", () => {
    const { blocks } = formatBulkVoteImport(baseInput);
    expect(blocks[blocks.length - 1]).toEqual({ type: "divider" });
    expect(blocks[blocks.length - 2]).toMatchObject({ type: "context" });
  });
});
