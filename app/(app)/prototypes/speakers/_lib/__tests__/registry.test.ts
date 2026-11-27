import { loadSection } from "../data";
import { mockIntegrityIssues } from "../integrity";
import { buildPageModel } from "../model";
import { isSpeakerKey, speakerEntry, voteSlug } from "../registry";
import { SPEAKER_KEYS } from "../schema";

const STAGING = "https://nlwezarmekvpiyifvudk.supabase.co";
const PROD = "https://dicjduxihmitmrniptqe.supabase.co";

describe("registry", () => {
  it("knows the four demo keys and nothing else", () => {
    expect(SPEAKER_KEYS).toEqual(["hassabis", "mamdani", "lebron", "musk"]);
    expect(isSpeakerKey("musk")).toBe(true);
    expect(isSpeakerKey("obama")).toBe(false);
    expect(isSpeakerKey("")).toBe(false);
  });

  it("picks the slug for the deployment's database", () => {
    const slug = { prod: "demis-hassabis-53f7d8", staging: "demis-hassabis-c089dd" };
    expect(voteSlug(slug, PROD)).toBe("demis-hassabis-53f7d8");
    expect(voteSlug(slug, STAGING)).toBe("demis-hassabis-c089dd");
    expect(voteSlug({ prod: "only-prod", staging: null }, STAGING)).toBe("only-prod");
  });

  it.each(SPEAKER_KEYS)("%s: the real dossier parses and the mock layer fits it", (key) => {
    const { research, mock } = speakerEntry(key);
    expect(research.key).toBe(key);
    expect(mockIntegrityIssues(research, mock)).toEqual([]);
  });
});

describe("buildPageModel", () => {
  it("computes the request's decisions once", () => {
    const model = buildPageModel("hassabis", { stream: "slow" }, STAGING);
    expect(model.profile).toBe("slow");
    expect(model.pagePath).toBe("/prototypes/speakers/hassabis");
    expect(model.voteHref).toContain("demis-hassabis-c089dd");
    expect(model.shareUrl.endsWith("/profiles/demis-hassabis-53f7d8")).toBe(true);
    expect(model.triad.conversations.count).toBe(model.research.appearances.length);
    expect(buildPageModel("hassabis", {}, PROD).voteHref).toContain("demis-hassabis-53f7d8");
  });

  it("locks the show too when a row's Vote is followed, in the deployment's database", () => {
    const staging = buildPageModel("hassabis", {}, STAGING).showVoteHref.dwarkesh;
    expect(staging).toContain("podcast=dwarkesh-podcast-9e1ec162");
    expect(staging).toContain("guest=demis-hassabis-c089dd");
    expect(buildPageModel("hassabis", {}, PROD).showVoteHref.dwarkesh).toContain("podcast=dwarkesh-podcast-417b8c2c");
    expect(Object.keys(buildPageModel("musk", {}, STAGING).showVoteHref)).toHaveLength(8);
  });
});

describe("loadSection", () => {
  it("answers at once when streaming is off", async () => {
    const model = buildPageModel("musk", { stream: "off" }, STAGING);
    expect((await loadSection(model, "fans")).fans).toHaveLength(10);
  });

  it("waits the section's staged delay first", async () => {
    jest.useFakeTimers();
    try {
      const model = buildPageModel("musk", {}, STAGING);
      let done = false;
      const pending = loadSection(model, "intelligence").then(() => {
        done = true;
      });
      await jest.advanceTimersByTimeAsync(2199);
      expect(done).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await pending;
      expect(done).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });
});
