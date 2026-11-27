import type { MouseEvent } from "react";
import type * as FlowExit from "../flowExit";
import { exitHref, flowHref, parseFlowUrl, type FlowUrlState } from "../../../_lib/state";

/*
 * LEAVING THE FLOW BACK THROUGH HISTORY (`flowExit.ts`). The Navigation API is stubbed on
 * `window.navigation`; `beforeWrite` is module state, so every test loads a fresh module.
 */

type Entry = { key: string; url: string; index: number; sameDocument: boolean };
type Spec = string | { url: string; sameDocument?: boolean; key?: string };

const ORIGIN = "http://localhost";
const CALLER = "/podcasts/a";
const PAIR = "podcast=jre&guest=naval";

let flowExit: typeof FlowExit;
let entries: Entry[] = [];

/** Sets history to `specs`, oldest first; the last one is the current entry. */
function setHistory(specs: Spec[]): void {
  entries = specs.map((spec, index) => {
    const s = typeof spec === "string" ? { url: spec } : spec;
    return { key: s.key ?? `k${index}`, url: `${ORIGIN}${s.url}`, index, sameDocument: s.sameDocument ?? true };
  });
  Object.defineProperty(window, "navigation", {
    configurable: true,
    writable: true,
    value: { currentEntry: entries[entries.length - 1] ?? null, entries: () => entries },
  });
}

const state = (qs: string): FlowUrlState => parseFlowUrl(new URLSearchParams(qs));
const flowStep = (qs: string, path = "/nominate/comment") => `${path}?${qs}`;
/** The exit to `back` the flow's Close builds. */
const exitOf = (s: FlowUrlState) => exitHref(s, s.back!);

beforeEach(async () => {
  jest.resetModules();
  flowExit = await import("../flowExit");
  Reflect.deleteProperty(window, "navigation");
});

afterEach(() => {
  jest.restoreAllMocks();
  Reflect.deleteProperty(window, "navigation");
  window.history.replaceState(null, "", "/");
});

describe("stepsBackTo: the caller's entry", () => {
  const s = state(`${PAIR}&back=${encodeURIComponent(CALLER)}`);
  const step = flowStep(`${PAIR}&back=${encodeURIComponent(CALLER)}`);

  it("is one step back behind one flow entry", () => {
    setHistory([CALLER, step]);
    expect(flowExit.stepsBackTo(exitHref(s, CALLER), s)).toBe(1);
  });

  it("is behind every flow step of this document", () => {
    const back = `back=${encodeURIComponent(CALLER)}`;
    setHistory([CALLER, `/nominate?podcast=jre&${back}`, `/nominate?${PAIR}&${back}`, flowStep(`${PAIR}&door=1&${back}`)]);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(3);
  });

  it("matches the query back names, and any query when back names none", () => {
    const withQuery = state(`${PAIR}&back=${encodeURIComponent(`${CALLER}?tab=votes`)}`);
    setHistory([`${CALLER}?tab=votes`, step]);
    expect(flowExit.stepsBackTo(exitOf(withQuery), withQuery)).toBe(1);
    setHistory([CALLER, step]);
    expect(flowExit.stepsBackTo(exitOf(withQuery), withQuery)).toBe(0);
    setHistory([`${CALLER}?tab=other`, step]);
    expect(flowExit.stepsBackTo(exitOf(withQuery), withQuery)).toBe(0);

    setHistory([`${CALLER}?tab=votes&x=1`, step]);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(1);
  });

  it("is not there: another document, nothing, or another page", () => {
    setHistory([{ url: CALLER, sameDocument: false }, step]);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(0);
    setHistory([step]);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(0);
    setHistory(["/podcasts/b", step]);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(0);
    setHistory([`${CALLER}/guests/x`, step]);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(0);
  });

  it("is not reached through a flow entry of another document", () => {
    setHistory([CALLER, { url: flowStep(PAIR, "/nominate"), sameDocument: false }, step]);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(0);
  });

  it("is not reached when the current entry is not a flow step", () => {
    setHistory([CALLER, step, CALLER]);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(0);
  });
});

describe("stepsBackTo: a write in the flow", () => {
  const s = state(`${PAIR}&back=${encodeURIComponent(CALLER)}`);
  const step = flowStep(`${PAIR}&back=${encodeURIComponent(CALLER)}`);

  it("makes the caller's entry stale: navigate", () => {
    setHistory([CALLER, step]);
    flowExit.noteFlowWrite();
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(0);
  });

  it("is ignored with ret=history", () => {
    const history = state(`${PAIR}&back=${encodeURIComponent(CALLER)}&ret=history`);
    setHistory([CALLER, step]);
    flowExit.noteFlowWrite();
    expect(flowExit.stepsBackTo(exitOf(history), history)).toBe(1);
  });

  it("does not mark a caller entry pushed after it", () => {
    setHistory([CALLER, step]);
    flowExit.noteFlowWrite();
    setHistory([CALLER, step, { url: CALLER, key: "fresh" }, { url: step, key: "fresh-step" }]);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(1);
  });

  it("is forgotten by a fresh module (a new document)", () => {
    setHistory([CALLER, step]);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(1);
  });
});

describe("stepsBackTo: always navigates", () => {
  const back = `back=${encodeURIComponent(CALLER)}`;
  const step = flowStep(`${PAIR}&${back}`);

  beforeEach(() => setHistory([CALLER, step]));

  it("with ret=reload", () => {
    const s = state(`${PAIR}&${back}&ret=reload`);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(0);
  });

  it("with a sign-up owed onboarding", () => {
    const s = state(`${PAIR}&${back}&auth=email`);
    expect(exitOf(s)).toBe(`${CALLER}?auth=email`);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(0);
    expect(flowExit.stepsBackTo(CALLER, s)).toBe(0);
  });

  it("for any href but the exit to back", () => {
    const s = state(`${PAIR}&${back}`);
    expect(flowExit.stepsBackTo(flowHref({ ...s, step: "done" }), s)).toBe(0);
    expect(flowExit.stepsBackTo("/", s)).toBe(0);
    expect(flowExit.stepsBackTo(`${CALLER}?tab=votes`, s)).toBe(0);
  });

  it("without back", () => {
    const s = state(PAIR);
    expect(flowExit.stepsBackTo("/", s)).toBe(0);
    expect(flowExit.stepsBackTo(CALLER, s)).toBe(0);
  });

  it("without the Navigation API", () => {
    Reflect.deleteProperty(window, "navigation");
    const s = state(`${PAIR}&${back}`);
    expect(flowExit.stepsBackTo(exitOf(s), s)).toBe(0);
    expect(() => flowExit.noteFlowWrite()).not.toThrow();
  });
});

describe("leaveByHistory / onExitClick", () => {
  const back = `back=${encodeURIComponent(CALLER)}`;
  const step = flowStep(`${PAIR}&${back}`);

  function onFlowStep(): jest.SpyInstance {
    window.history.replaceState(null, "", step);
    setHistory([CALLER, `/nominate?${PAIR}&${back}`, step]);
    return jest.spyOn(window.history, "go").mockImplementation(() => undefined);
  }

  function click(patch: Partial<Record<"button" | "defaultPrevented" | "metaKey" | "ctrlKey" | "shiftKey" | "altKey", unknown>> = {}) {
    const preventDefault = jest.fn();
    const e = { button: 0, defaultPrevented: false, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, preventDefault, ...patch };
    return { e: e as unknown as MouseEvent<HTMLAnchorElement>, preventDefault };
  }

  it("goes back the steps to the caller, reading the state from the URL", () => {
    const go = onFlowStep();
    expect(flowExit.leaveByHistory(CALLER)).toBe(true);
    expect(go).toHaveBeenCalledWith(-2);
  });

  it("returns false and stays put when it cannot", () => {
    const go = onFlowStep();
    expect(flowExit.leaveByHistory("/")).toBe(false);
    flowExit.noteFlowWrite();
    expect(flowExit.leaveByHistory(CALLER)).toBe(false);
    expect(go).not.toHaveBeenCalled();
  });

  it("goes back on a plain left click, and prevents the link", () => {
    const go = onFlowStep();
    const { e, preventDefault } = click();
    flowExit.onExitClick(e, CALLER);
    expect(go).toHaveBeenCalledWith(-2);
    expect(preventDefault).toHaveBeenCalled();
  });

  it.each([{ metaKey: true }, { ctrlKey: true }, { shiftKey: true }, { altKey: true }, { button: 1 }, { defaultPrevented: true }])(
    "follows the link on %p",
    (patch) => {
      const go = onFlowStep();
      const { e, preventDefault } = click(patch);
      flowExit.onExitClick(e, CALLER);
      expect(go).not.toHaveBeenCalled();
      expect(preventDefault).not.toHaveBeenCalled();
    },
  );

  it("follows the link on a plain click that cannot go back", () => {
    const go = onFlowStep();
    const { e, preventDefault } = click();
    flowExit.onExitClick(e, "/");
    expect(go).not.toHaveBeenCalled();
    expect(preventDefault).not.toHaveBeenCalled();
  });
});
