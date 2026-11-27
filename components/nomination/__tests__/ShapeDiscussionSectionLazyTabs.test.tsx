// Set env vars BEFORE any imports — frontendAuthService validates supabaseUrl at import time.
process.env.NEXT_PUBLIC_SUPABASE_URL =
  process.env.NEXT_PUBLIC_SUPABASE_URL || "https://test.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY =
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "test-anon-key";

export {}; // force module scope — see topFansStaticRender.test.tsx's identical `require`-only top-level declarations

/**
 * Proves the podcast-wide "Shape What Gets Discussed" section's lazy-tab
 * restructure (2026-09 merge of topics_statements/topics_questions into one
 * "All" query): the "All" tab is its own merged (no `type` filter)
 * useTopicsInfinite query, fired unconditionally, while "Topics"/"Questions"
 * are separate per-type queries that must NOT fetch until their own tab is
 * actually active.
 *
 * Renders the REAL ShapeDiscussionSection + useTopicsInfinite + TanStack Query
 * machinery; only `fetch` is mocked (network boundary), so the `enabled` wiring
 * is exercised for real rather than asserted against a mocked hook.
 */
// `require`d (not `import`ed) deliberately — see the identical gotcha called
// out in topicsStaticRender.test.tsx / getServerSideProps.test.ts: ES
// `import`s are hoisted above the process.env assignments above, and
// ShapeDiscussionSection transitively imports frontendAuthService (via
// AtomicTopics -> useTopics -> utils/auth), which validates supabaseUrl at
// module-load time.
const { render, screen, fireEvent, waitFor } = require("@testing-library/react");
const { QueryClient, QueryClientProvider } = require("@tanstack/react-query");

jest.mock("@/hooks/useAccessToken", () => ({
  useAccessToken: () => ({ accessToken: null, isLoading: false }),
}));
// `marked` is ESM-only and pulled in transitively (via the admin seed-review
// components ShapeDiscussionSection imports); Jest's default transform can't
// parse node_modules ESM — same workaround as topicsStaticRender.test.tsx.
jest.mock("marked", () => ({ marked: (s: string) => s, Marked: class {} }));

const fetchMock = jest.fn((url: RequestInfo | URL) => {
  const u = String(url);
  if (u.includes("/api/v2/topics")) {
    return Promise.resolve({
      ok: true,
      json: async () => ({
        success: true,
        data: { topics: [], pagination: { page: 1, limit: 5, total_count: 0, total_pages: 0 } },
      }),
    });
  }
  // Generic safe response for ancillary calls (e.g. /api/v2/autoseed).
  return Promise.resolve({ ok: true, json: async () => ({ success: true, data: {} }) });
});
global.fetch = fetchMock as unknown as typeof fetch;

function renderSection() {
  const { ShapeDiscussionSection } = require("@/components/nomination/ShapeDiscussionSection");
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ShapeDiscussionSection
        questions={[]}
        topics={[]}
        newQuestion=""
        onNewQuestionChange={() => {}}
        onAskQuestion={() => {}}
        podcastId="pod-1"
        podcastName="The Pod"
      />
    </QueryClientProvider>,
  );
}

const topicsUrls = () =>
  fetchMock.mock.calls.map((c) => String(c[0])).filter((u) => u.includes("/api/v2/topics"));

describe("ShapeDiscussionSection — lazy per-type tabs", () => {
  beforeEach(() => {
    fetchMock.mockClear();
  });

  it("fetches only the merged (no `type`) query on initial render — not the per-type ones", async () => {
    renderSection();

    await waitFor(() => expect(topicsUrls().length).toBeGreaterThan(0));

    const urls = topicsUrls();
    // The "All" tab's own merged query has no `type` param at all.
    expect(urls.some((u) => !u.includes("type=statement") && !u.includes("type=question"))).toBe(true);
    // Neither per-type (lazy) query has fired yet — the user hasn't opened
    // either tab.
    expect(urls.some((u) => u.includes("type=statement"))).toBe(false);
    expect(urls.some((u) => u.includes("type=question"))).toBe(false);
  });

  it("fetches the statement-only query once the Topics tab is opened, and stays cached after", async () => {
    renderSection();
    await waitFor(() => expect(topicsUrls().length).toBeGreaterThan(0));
    const callsBeforeClick = fetchMock.mock.calls.length;

    fireEvent.click(screen.getByRole("button", { name: /^Topics/i }));

    await waitFor(() => {
      expect(topicsUrls().some((u) => u.includes("type=statement"))).toBe(true);
    });
    expect(fetchMock.mock.calls.length).toBeGreaterThan(callsBeforeClick);

    // Switching back to "All" and re-opening "Topics" must not re-fetch within
    // the query's staleTime — react-query serves the cached entry.
    const callsAfterFirstOpen = fetchMock.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /^All/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Topics/i }));
    expect(fetchMock.mock.calls.length).toBe(callsAfterFirstOpen);
  });

  it("fetches the question-only query once the Questions tab is opened", async () => {
    renderSection();
    await waitFor(() => expect(topicsUrls().length).toBeGreaterThan(0));

    expect(topicsUrls().some((u) => u.includes("type=question"))).toBe(false);

    fireEvent.click(screen.getByRole("button", { name: /^Questions/i }));

    await waitFor(() => {
      expect(topicsUrls().some((u) => u.includes("type=question"))).toBe(true);
    });
  });
});
