/** @jest-environment node */
import { prerender } from "react-dom/static";
import type { SimilarPodFacts } from "../../_lib/loaders/bundles";

/** The page's sections statement's cards (`model.data.similar`). */
const loadSimilarPods = jest.fn<Promise<Record<string, SimilarPodFacts>>, []>();
jest.mock("@/app/_shared/primitives/SiteLink", () => ({
  SiteLink: ({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) => (
    <a href={href} className={className}>
      {children}
    </a>
  ),
}));
jest.mock("@/app/_shared/primitives/SectionShell", () => ({ SectionShell: ({ children }: { children: React.ReactNode }) => <section>{children}</section> }));

import { SimilarPods } from "../SimilarPods";

const model = {
  podcast: { name: "The Show", slug: "the-show", page_config: { similar_pods: [{ name: "Other Show", slug: "other-show", description: "Another one" }] } },
  data: { similar: () => loadSimilarPods() },
} as unknown as Parameters<typeof SimilarPods>[0]["model"];

async function html(): Promise<string> {
  const { prelude } = await prerender(<SimilarPods model={model} />);
  const reader = prelude.getReader();
  const decoder = new TextDecoder();
  let out = "";
  for (let chunk = await reader.read(); !chunk.done; chunk = await reader.read()) out += decoder.decode(chunk.value);
  return out;
}

/** The text of the count line whose label is `unit`, and whether it is hidden. */
function countLine(markup: string, unit: string): { text: string; hidden: boolean } {
  const at = markup.indexOf(`<!-- --> <!-- -->${unit}</span>`);
  if (at < 0) throw new Error(`no ${unit} line`);
  const line = markup.lastIndexOf("<span class=\"flex items-center gap-1", at);
  const text = markup.slice(markup.lastIndexOf("<span>", at) + "<span>".length, at);
  return { text, hidden: markup.slice(line, markup.indexOf(">", line)).includes("invisible") };
}

beforeEach(() => jest.clearAllMocks());

describe("SimilarPods counts", () => {
  it("shows known counts", async () => {
    loadSimilarPods.mockResolvedValueOnce({ "other-show": { imageUrl: null, host: null, nominations: 12, votes: 1500 } });
    const markup = await html();
    expect(countLine(markup, "nominees")).toEqual({ text: "12", hidden: false });
    expect(countLine(markup, "votes")).toEqual({ text: "1.5K", hidden: false });
  });

  it("never shows 0 for a count whose read failed: the line keeps its space, hidden", async () => {
    loadSimilarPods.mockResolvedValueOnce({ "other-show": { imageUrl: null, host: null, nominations: 4, votes: null } });
    const markup = await html();
    expect(countLine(markup, "nominees")).toEqual({ text: "4", hidden: false });
    expect(countLine(markup, "votes")).toEqual({ text: "—", hidden: true });
  });

  it("hides both counts when the facts read failed", async () => {
    loadSimilarPods.mockResolvedValueOnce({});
    const markup = await html();
    expect(countLine(markup, "nominees").hidden).toBe(true);
    expect(countLine(markup, "votes").hidden).toBe(true);
    expect(markup).not.toMatch(/>0<!-- --> <!-- -->(votes|nominees)/);
  });
});
