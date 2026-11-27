/** @jest-environment node */
// /spin's arena is in the prerendered HTML itself, never a hidden block revealed by `$RC` (spin.md, "Data
// path": a boundary's finished content over React's outlining size went out behind the swap). The page is
// rendered the way Next prerenders it: its server components resolved, then Fizz's static prerender, with
// the outlining size at its smallest, so ANY boundary above the arena would outline it. The arena's read
// never throws: with every read failing it is the committed pool as built, still inline.
import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { prerenderToNodeStream } from "react-dom/static";
import SpinPage from "../../page";
import { loadPoolForDatabase, readSpinPool } from "@/services/spin";
import { loadHiddenNominations } from "@/app/_shared/lib/hiddenNominations";

jest.mock("next/cache", () => ({ cacheLife: jest.fn() }));
jest.mock("react-dom", () => ({ ...jest.requireActual("react-dom"), preload: jest.fn() }));
jest.mock("@/app/_shared/lib/timing", () => ({ timedQuery: (_label: string, read: PromiseLike<unknown>) => Promise.resolve(read) }));
jest.mock("@/db/client", () => ({ getDb: async () => ({}) }));
jest.mock("@/app/_shared/lib/hiddenNominations", () => ({ ...jest.requireActual("@/app/_shared/lib/hiddenNominations"), loadHiddenNominations: jest.fn() }));
jest.mock("@/lib/spin/data", () => ({ spinSpeakers: [], spinShows: [], spinCards: [], toSpeaker: (x: unknown) => x, toCards: (x: unknown) => x }));
jest.mock("@/services/spin", () => ({ loadPoolForDatabase: jest.fn(), readSpinPool: jest.fn(), loadSpinScope: jest.fn(), loadSwipeDeck: jest.fn() }));
// The client islands around the arena: the viewer's context (a pass-through here) and the page's effects (nothing on the server).
jest.mock("@/app/_shared/islands/viewer/ViewerProvider", () => ({ ViewerProvider: ({ children }: { children: ReactNode }) => children }));
jest.mock("@/app/_shared/sections/play/islands/PlayPageEffects", () => ({ PlayPageEffects: () => null }));
// The phone's tab bar (reads the router and the viewer in the browser); /spin passes its path, so it adds no boundary.
jest.mock("@/app/(app)/_components/shell/islands/MobileTabBar", () => ({ MobileTabBar: () => null }));
// The machine itself (a client component) as a box of the arena's size: what matters is where it lands.
jest.mock("../SpinArena", () => ({
  SpinArena: ({ cards }: { cards: unknown[] }) => (
    <div data-skeleton-target="spin-arena" data-cards={cards.length}>
      {"x".repeat(20_000)}
    </div>
  ),
}));

/** The server components resolved, as Flight does before Fizz renders the HTML. */
async function resolve(node: ReactNode): Promise<ReactNode> {
  if (Array.isArray(node)) return Promise.all(node.map(resolve));
  if (!isValidElement(node)) return node;
  const el = node as ReactElement<{ children?: ReactNode }>;
  if (typeof el.type === "function" && el.type.constructor.name === "AsyncFunction") {
    return resolve(await (el.type as (props: unknown) => Promise<ReactNode>)(el.props));
  }
  const children = el.props.children === undefined ? undefined : await resolve(Children.toArray(el.props.children));
  return { ...el, props: { ...el.props, ...(children === undefined ? {} : { children }) } } as ReactElement;
}

async function prerenderedHtml(): Promise<string> {
  // Inside an element, as the root layout's document holds the page (a boundary at the very root is never outlined).
  const { prelude } = await prerenderToNodeStream(<div data-root-layout="">{await resolve(SpinPage())}</div>, { progressiveChunkSize: 1 });
  let html = "";
  for await (const chunk of prelude) html += chunk.toString();
  return html;
}

function expectInline(html: string) {
  const arena = html.indexOf("data-skeleton-target=\"spin-arena\"");
  expect(arena).toBeGreaterThan(-1);
  expect(html).not.toMatch(/<div hidden id="S:/);
  expect(html).not.toContain("$RC(");
  expect(html).not.toContain("data-skeleton=");
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(console, "error").mockImplementation(() => {});
  (loadHiddenNominations as jest.Mock).mockResolvedValue([]);
  (readSpinPool as jest.Mock).mockResolvedValue({ speakers: [], cards: [] });
});
afterEach(() => jest.restoreAllMocks());

it("the arena is in the document itself: no boundary, no hidden block, no reveal script", async () => {
  (loadPoolForDatabase as jest.Mock).mockResolvedValue({ speakers: [], shows: [], cards: [{}, {}], testPool: false });
  const html = await prerenderedHtml();
  expectInline(html);
  expect(html).toContain("data-cards=\"2\"");
});

it("every read failing: the pool as built, still inline (the arena's read never throws)", async () => {
  (loadPoolForDatabase as jest.Mock).mockRejectedValue(new Error("down"));
  (loadHiddenNominations as jest.Mock).mockRejectedValue(new Error("down"));
  (readSpinPool as jest.Mock).mockRejectedValue(new Error("down"));
  expectInline(await prerenderedHtml());
});
