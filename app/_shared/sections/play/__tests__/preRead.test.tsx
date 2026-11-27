/** @jest-environment node */
// A page that reads its Spin pool and Swipe deck in its own statement hands them to PageSpin / PageSwipe,
// which then read nothing; null is a read that failed, rendered as each machine's failed state.
import type { ReactElement } from "react";
import { PageSpin } from "../PageSpin";
import { PageSwipe } from "../PageSwipe";
import type { SpinScopeData } from "@/lib/spin/scopeLogic";
import type { SwipeDeckData } from "@/lib/swipe/types";

const loadSpinScope = jest.fn(async () => POOL);
const loadSwipeDeckFor = jest.fn(async () => DECK);
jest.mock("../load", () => ({ loadSpinScope: (...a: unknown[]) => loadSpinScope(...(a as [])), loadSwipeDeckFor: (...a: unknown[]) => loadSwipeDeckFor(...(a as [])) }));
jest.mock("../spin/SpinMini", () => ({ SpinMini: () => null }));
jest.mock("../swipe/SwipeMini", () => ({ SwipeMini: () => null }));
jest.mock("../islands/RecordScreen", () => ({ RecordScreen: () => null }));

const POOL = { lock: "speaker", pinnedKey: "n-ada", speakers: [], shows: [], cards: [], candidates: [], asOf: "" } as unknown as SpinScopeData;
const DECK = { rooms: [{ id: "show:ada" }], asOf: "" } as unknown as SwipeDeckData;

/** The props of the first element in `tree` whose type is named `name`. */
function propsOf(tree: unknown, name: string): Record<string, unknown> | null {
  if (!tree || typeof tree !== "object") return null;
  const el = tree as ReactElement<Record<string, unknown>> & { type: { name?: string } | string };
  if (typeof el.type === "function" && (el.type as { name?: string }).name === name) return el.props;
  const children = (el.props as { children?: unknown } | undefined)?.children;
  for (const child of Array.isArray(children) ? children : [children]) {
    const found = propsOf(child, name);
    if (found) return found;
  }
  return null;
}

beforeEach(() => jest.clearAllMocks());

test("PageSpin reads its pool unless the page passed one", async () => {
  const own = await PageSpin({ scope: { kind: "speaker", id: "ada-id" } } as never);
  expect(loadSpinScope).toHaveBeenCalledTimes(1);
  expect(propsOf(own, "SpinMini")?.scope).toBe(POOL);

  const given = await PageSpin({ scope: { kind: "speaker", id: "ada-id" }, pool: POOL } as never);
  expect(loadSpinScope).toHaveBeenCalledTimes(1);
  expect(propsOf(given, "SpinMini")?.scope).toBe(POOL);

  const failed = await PageSpin({ scope: { kind: "speaker", id: "ada-id" }, pool: null } as never);
  expect(loadSpinScope).toHaveBeenCalledTimes(1);
  expect(propsOf(failed, "SpinMini")?.scope).toBeNull();
});

test("PageSwipe reads its deck unless the page passed one", async () => {
  const props = { scope: { nomineeProfileId: "ada-id" }, surface: "profile", title: "t", subtitle: "s" } as const;
  const own = await PageSwipe(props as never);
  expect(loadSwipeDeckFor).toHaveBeenCalledTimes(1);
  expect(propsOf(own, "SwipeMini")?.data).toBe(DECK);

  const given = await PageSwipe({ ...props, data: DECK } as never);
  expect(loadSwipeDeckFor).toHaveBeenCalledTimes(1);
  expect(propsOf(given, "SwipeMini")?.data).toBe(DECK);

  const failed = await PageSwipe({ ...props, data: null } as never);
  expect(loadSwipeDeckFor).toHaveBeenCalledTimes(1);
  expect(propsOf(failed, "SwipeMini")?.data).toBeNull();

  expect(await PageSwipe({ ...props, data: { rooms: [], asOf: "" } } as never)).toBeNull();
});
