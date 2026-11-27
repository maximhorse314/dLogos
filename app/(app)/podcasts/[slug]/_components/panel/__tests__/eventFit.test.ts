import { PODCAST_EVENTS } from "@/constants/podcastEvents";
import { fitStyleBytes, SKELETON_FIT_INLINE_LIMIT } from "@/app/_shared/lib/skeletonFit";
import { fitMatches } from "@/app/_shared/lib/__tests__/fitInPlace";
import { EVENT_FIT_ID, EVENT_FIT_ROOT, EVENT_RESPONSES_FIT_ID, eventFitVars } from "../eventFit";

const [PANEL, DEBATE] = PODCAST_EVENTS;

describe("the event pages' skeleton fit", () => {
  // Measured on the demo build (the show seeded locally), 2026-10-21: 390 px and 1440 px.
  it("gives each event's measured heights", () => {
    expect(eventFitVars(PANEL)).toEqual({
      "--ev-hd-m": "141px",
      "--ev-hd-d": "161px",
      "--ev-st-m": "346.4px",
      "--ev-st-d": "218.4px",
      "--ev-fm-m": "1027px",
      "--ev-fm-d": "857.5px",
      "--ev-rh-m": "85px",
      "--ev-rh-d": "85px",
    });
    expect(eventFitVars(DEBATE)).toEqual({
      "--ev-hd-m": "151px",
      "--ev-hd-d": "138.5px",
      "--ev-st-m": "218.4px",
      "--ev-st-d": "162.8px",
      "--ev-fm-m": "984px",
      "--ev-fm-d": "814.5px",
      "--ev-rh-m": "106px",
      "--ev-rh-d": "85px",
    });
  });

  it("stays one inline <style> for every event", () => {
    for (const event of PODCAST_EVENTS) {
      const bytes = fitStyleBytes(EVENT_FIT_ROOT, EVENT_FIT_ID, eventFitVars(event));
      expect(bytes).toBeLessThan(SKELETON_FIT_INLINE_LIMIT);
    }
  });
});

describe("EVENT_FIT_ROOT: the fit applies only once its <style> is in place (page playbook §5)", () => {
  it.each([EVENT_FIT_ID])("hole %s: never while its <style> waits in React's hidden block, and once revealed", (id) => {
    expect(fitMatches(EVENT_FIT_ROOT, id, "before")).toEqual({ waiting: false, inPlace: true });
  });
  it("the responses body's own fit: the same, inside the root", () => {
    expect(fitMatches(EVENT_FIT_ROOT, EVENT_RESPONSES_FIT_ID, "inside")).toEqual({ waiting: false, inPlace: true });
  });
});
