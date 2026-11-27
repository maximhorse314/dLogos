import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import { fitMatches } from "@/app/_shared/lib/__tests__/fitInPlace";
import type { SpeakerSectionCanonicalId } from "@/lib/profile/sections";
import { activityBox, entityFitVars, fanContentFitVars, ownerFitVars, PROFILE_FIT_IDS, PROFILE_FIT_ROOT, speakerContentFitVars, VIEWER_FIT_LANDED } from "../skeletonFit";
import type { ProfilePageModel } from "../pageModel";

const LIST: SpeakerSectionCanonicalId[] = ["kairon", "spin", "topics", "nominations", "swipe", "voices", "activity", "community", "share"];

function model(view: "speaker" | "fan", profile: Partial<ProfilePageModel["profile"]>, displayName = "Ada Lovelace"): ProfilePageModel {
  return { view, displayName, xHandle: profile.x_handle?.replace(/^@/, "") ?? null, profile: { bio: null, categories: [], tags: [], ...profile } } as ProfilePageModel;
}

const bytes = (vars: Record<string, string | number>) => fitStyleBytes(PROFILE_FIT_ROOT, PROFILE_FIT_IDS.content, vars);

describe("text heights come from textFit at each box's width", () => {
  it("a long name wraps on a phone, not on a desktop; a short one never", () => {
    const long = entityFitVars(model("speaker", {}, "Alexandria Ocasio-Cortez"), { listIds: LIST, renderedIds: LIST, socials: 1, hosts: true });
    expect(long["--sk-nm"]).toBe(2);
    expect(long["--sk-nd"]).toBeUndefined();
    const short = entityFitVars(model("speaker", {}, "Sam Altman"), { listIds: LIST, renderedIds: LIST, socials: 1, hosts: true });
    expect(short["--sk-nm"]).toBeUndefined();
  });

  it("Recent Activity's box: cards stacked on a phone, paired on a desktop, the empty state", () => {
    const one = { title: "Ada Lovelace voted for", detail: "Lex", link: true };
    const long = { title: "Ada Lovelace voted for", detail: "The Very Long Podcast Name Of Many Words", link: true };
    expect(activityBox([])).toEqual({ m: 146, d: 165 });
    expect(activityBox([one])).toEqual({ m: 54, d: 73 });
    const two = activityBox([one, long]);
    // A box of one card is that card's height less 12 (a phone) or plus 7 (a desktop).
    expect(two.m).toBe(activityBox([one]).m + 12 + activityBox([long]).m + 12);
    expect(activityBox([long]).m).toBeGreaterThan(activityBox([one]).m);
    expect(two.d).toBe(Math.max(activityBox([one]).d, activityBox([long]).d));
  });
});

describe("entityFitVars", () => {
  it("shows the fan skeletons and hides the speaker's for a fan", () => {
    const vars = entityFitVars(model("fan", { bio: "Listens to everything." }), { listIds: LIST, renderedIds: [], socials: 0, hosts: false });
    expect(vars).toMatchObject({ "--sk-d-speaker": "none", "--sk-v-fan": "block", "--sk-fb": "block" });
  });

  it("follows the speaker's layout and sizes the hero", () => {
    const vars = entityFitVars(model("speaker", { x_handle: "@saylor", categories: [], tags: [] }, "Michael Saylor"), {
      listIds: LIST,
      renderedIds: ["nominations", "kairon", "spin", "activity"],
      socials: 1,
      hosts: false,
    });
    expect(vars["--sk-d-voices"]).toBe("none");
    expect(vars["--sk-d-topics"]).toBeUndefined();
    expect(vars["--sk-o-kairon"]).toBe(1);
    expect(vars["--sk-so2"]).toBe("none");
    expect(vars["--sk-d-hosts"]).toBe("none");
    expect(vars["--sk-d-chips"]).toBe("none");
    expect(vars["--sk-saylor"]).toBe("block");
  });
});

describe("ownerFitVars (the page's viewer fit, the fan view's owner)", () => {
  it("shows the gated parts and the owner's own, with their buttons' rows from textFit", () => {
    const vars = ownerFitVars({ pledgingUi: true, prompt: true, activityEmpty: "Nothing here yet. Vote for a guest and it shows up on this page." });
    expect(vars).toMatchObject({ ...VIEWER_FIT_LANDED, "--sk-ow": "inline-flex", "--sk-owb": "block", "--sk-ov": "none", "--sk-op": "block" });
    // A phone always gives "View my pledges" its own row over "Share" and "Settings"; a desktop never wraps them.
    expect(vars["--sk-oar"]).toBe(2);
    expect(vars["--sk-oard"]).toBeUndefined();
    expect(vars["--sk-ofael"]).toBe(2);
  });

  it("leaves the prompt out once they follow someone or said Not now", () => {
    expect(ownerFitVars({ pledgingUi: false, prompt: false, activityEmpty: "x" })["--sk-op"]).toBeUndefined();
  });
});

describe("Recent Appearances' cards", () => {
  const fit = (appearances: number) =>
    speakerContentFitVars({ empty: [], topics: false, board: { rows: 6, badged: 1, oneBadge: 0, more: false }, fans: 10, activity: [], appearances, podium: true, pledgeLine: null, statsLine: true });
  it("counts the cards, two to a line from 640 px", () => {
    expect([fit(5)["--sk-ar"], fit(5)["--sk-ard"]]).toEqual([5, 3]);
    expect([fit(1)["--sk-ar"], fit(1)["--sk-ard"]]).toEqual([1, 1]);
  });
  it("says nothing at the skeleton's default of three, or with none (the section is not there)", () => {
    expect(fit(3)["--sk-ar"]).toBeUndefined();
    expect(fit(0)["--sk-ar"]).toBeUndefined();
  });
});

describe("the fit stays under React's 500 B outlining threshold", () => {
  it("for the busiest speaker and fan", () => {
    const speaker = entityFitVars(
      model("speaker", { x_handle: "@saylor", bio: "b ".repeat(200), categories: ["a", "b", "c", "d", "e", "f"], tags: ["g"] }, "A Very Long Speaker Name Indeed"),
      { listIds: LIST, renderedIds: [...LIST].reverse(), socials: 0, hosts: false },
    );
    const speakerContent = speakerContentFitVars({
      empty: LIST,
      topics: true,
      board: { rows: 1, badged: 0, oneBadge: 1, more: true },
      fans: 3,
      activity: Array.from({ length: 10 }, () => ({ title: "A long name voted for", detail: "A long podcast name", link: true })),
      appearances: 10,
      podium: false,
      pledgeLine: "x ".repeat(80),
      statsLine: false,
    });
    const fan = entityFitVars(model("fan", { bio: "b ".repeat(200), website: "https://example.com" }, "A Very Long Fan Name Indeed Yes"), {
      listIds: LIST,
      renderedIds: [],
      socials: 0,
      hosts: false,
    });
    const fanContent = fanContentFitVars({ quadrants: { p: 0, s: 1, n: 2, e: 0 }, activityRows: 0, activityExtraLinesM: 9, showMore: false, activityEmpty: "x ".repeat(60) });
    const owner = ownerFitVars({ pledgingUi: true, prompt: true, activityEmpty: "x ".repeat(60) });
    for (const vars of [speaker, speakerContent, fan, fanContent, owner]) expect(bytes(vars)).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
  });
});

describe("PROFILE_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  it.each(Object.values(PROFILE_FIT_IDS))("hole %s: never while its <style> waits in React's hidden block, and once revealed", (id) => {
    expect(fitMatches(PROFILE_FIT_ROOT, id, "inside")).toEqual({ waiting: false, inPlace: true });
  });
});
