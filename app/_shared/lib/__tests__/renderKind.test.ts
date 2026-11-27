const mockWork = { getStore: jest.fn() };
const mockWorkUnit = { getStore: jest.fn() };
jest.mock("next/dist/server/app-render/work-async-storage.external", () => ({ workAsyncStorage: { getStore: () => mockWork.getStore() } }));
jest.mock("next/dist/server/app-render/work-unit-async-storage.external", () => ({
  workUnitAsyncStorage: { getStore: () => mockWorkUnit.getStore() },
}));

import { inRuntimeSave, markRenderKind } from "../renderKind";

/** One render: its work store (shared with every cache fill) and the work unit the caller runs in. */
function render(type: string | undefined, store: Record<string | symbol, unknown> = {}) {
  mockWork.getStore.mockReturnValue(store);
  mockWorkUnit.getStore.mockReturnValue(type ? { type } : undefined);
  return store;
}

const phase = process.env.NEXT_PHASE;
afterEach(() => {
  process.env.NEXT_PHASE = phase;
  jest.resetAllMocks();
});

describe("markRenderKind / inRuntimeSave", () => {
  it("marks a static prerender after the build (a URL's page saved at runtime, a revalidation)", () => {
    render("prerender");
    markRenderKind();
    expect(inRuntimeSave()).toBe(true);
  });

  it("never marks the build's own prerender", () => {
    render("prerender", { isBuildTimePrerendering: true });
    markRenderKind();
    expect(inRuntimeSave()).toBe(false);

    process.env.NEXT_PHASE = "phase-production-build";
    render("prerender");
    markRenderKind();
    expect(inRuntimeSave()).toBe(false);
  });

  it("never marks a request, a runtime-shell prefetch or a cache fill", () => {
    for (const type of ["request", "prerender-runtime", "cache", undefined]) {
      render(type);
      markRenderKind();
      expect(inRuntimeSave()).toBe(false);
    }
  });

  it("decides once per render: a later call (inside a cache fill) keeps the first answer", () => {
    const store = render("prerender");
    markRenderKind();
    mockWorkUnit.getStore.mockReturnValue({ type: "cache" });
    markRenderKind();
    expect(inRuntimeSave()).toBe(true);
    // Another render has its own work store.
    render("request");
    expect(inRuntimeSave()).toBe(false);
    mockWork.getStore.mockReturnValue(store);
    expect(inRuntimeSave()).toBe(true);
  });

  it("is false outside any render", () => {
    mockWork.getStore.mockReturnValue(undefined);
    mockWorkUnit.getStore.mockReturnValue(undefined);
    markRenderKind();
    expect(inRuntimeSave()).toBe(false);
  });
});
