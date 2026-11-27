import { readFileSync, readdirSync } from "fs";
import { join } from "path";

/**
 * EVERY SSR LIST IS A FIRST PAGE.
 *
 * `get_nomination_page_sections` shipped with limits on three of its seven lists.
 * topics, signatures and videos were sliced; media, links, catalysts and updates
 * were aggregated whole. Nobody noticed, because LazyMount was dropping those
 * sections out of the SSR HTML entirely — the rows crossed the wire and then had
 * nowhere to land.
 *
 * The moment that was fixed (#2204) the cost arrived all at once: an unbounded
 * `media` slice is one third-party embed per row, and a single nomination holding
 * 38 of them mounted 30 react-tweet fetches, 2 Instagram iframes, 4 Facebook post
 * iframes and 2 Reddit oEmbeds in one pass. The page went from 2,263 KiB to
 * 37,196 KiB and Lighthouse's LCP score went to zero.
 *
 * So this reads the SQL and the page SOURCE rather than rendering anything. The
 * failure mode is a list with no LIMIT, which renders perfectly — just slowly,
 * and only for nominations with enough rows that nobody tests against.
 *
 * Under `__tests__/pages/` and not beside the page: production `pageExtensions`
 * includes "ts", so a test in a non-api `pages/` subtree is imported as a ROUTE
 * and `next build` dies on `describe is not defined`.
 */

const MIGRATIONS = join(process.cwd(), "supabase/migrations");
const PAGE = join(
  process.cwd(),
  "pages/pages/podcasts/[slug]/guests/[xHandle]/index.tsx"
);

/**
 * The LATEST definition of the sections RPC, because migrations are
 * drop-and-recreate: asserting against the first file that mentions the function
 * would keep passing after a later migration reintroduced an unbounded list.
 */
function latestSectionsMigration(): string {
  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith(".sql"))
    .sort()
    .filter((f) =>
      readFileSync(join(MIGRATIONS, f), "utf8").includes(
        "CREATE OR REPLACE FUNCTION public.get_nomination_page_sections"
      )
    );
  expect(files.length).toBeGreaterThan(0);
  return readFileSync(join(MIGRATIONS, files[files.length - 1]), "utf8");
}

/**
 * Every list the RPC returns and the variable that bounds it.
 *
 * `topics` is the one that does not end in a LIMIT clause of its own: it
 * delegates to get_topics_with_stats, which takes the page size as an ARGUMENT
 * so that SSR page 1 and the client's page 2 stay one ordered sequence. Bounded
 * all the same — just somewhere a `LIMIT <var>` grep would never find it, which
 * is exactly why this table names the shape per list instead of assuming one.
 */
const SLICED_LISTS: Array<{ list: string; limitVar: string; delegated?: true }> = [
  { list: "topics", limitVar: "v_lim_topics", delegated: true },
  { list: "signatures", limitVar: "v_lim_signatures" },
  { list: "videos", limitVar: "v_lim_videos" },
  { list: "media", limitVar: "v_lim_media" },
  { list: "links", limitVar: "v_lim_links" },
  { list: "catalysts", limitVar: "v_lim_catalysts" },
  { list: "updates", limitVar: "v_lim_updates" },
];

describe("get_nomination_page_sections returns a first page, never a whole table", () => {
  const sql = latestSectionsMigration();

  it.each(SLICED_LISTS)(
    "$list is bounded by a LIMIT, not aggregated whole",
    ({ limitVar, delegated }) => {
      // The variable has to be declared, resolved from p_limits, and actually
      // reach the query. Declaring it and forgetting to use it is the silent
      // version of this bug — it reads as bounded and returns everything.
      expect(sql).toMatch(new RegExp(`${limitVar}\\s+INTEGER;`));
      expect(sql).toMatch(
        new RegExp(`${limitVar}\\s*:=\\s*COALESCE\\(\\(p_limits->>`)
      );
      expect(sql).toMatch(
        delegated
          ? new RegExp(`get_topics_with_stats[\\s\\S]{0,400}?${limitVar}\\b`)
          : new RegExp(`LIMIT ${limitVar}\\b`)
      );
    }
  );

  /**
   * A total counted from the returned slice is always <= the page size, which
   * pins total_pages at 1 and makes "show more" unreachable. Each of these is
   * counted by its own COUNT(*) BEFORE the slice is taken.
   */
  it.each(["media", "links", "catalysts", "updates"])(
    "reports a true total for %s, counted before the slice",
    (list) => {
      expect(sql).toMatch(new RegExp(`v_total_${list}\\s+BIGINT;`));
      expect(sql).toMatch(
        new RegExp(`SELECT COUNT\\(\\*\\)::BIGINT INTO v_total_${list}`)
      );
      expect(sql).toContain(`'total_${list}',`);
    }
  );
});

describe("the page asks for the same first page the RPC slices with", () => {
  const source = readFileSync(PAGE, "utf8");

  /**
   * A constant declared and never passed is the trap this guards: the RPC would
   * fall back to its own default, the page would seed rows it never asked for,
   * and "show more" would resume at the wrong offset.
   */
  it.each(["media", "links", "catalysts", "updates"])(
    "passes a %s limit in the sections RPC p_limits",
    (list) => {
      const call = source.slice(
        source.indexOf('supabase.rpc("get_nomination_page_sections"')
      );
      const params = call.slice(0, call.indexOf("})"));
      // A named *_LIMIT const, or (for device-aware limits like catalysts) the
      // registry entry resolved per device — both come from NOMINATION_PAGE_LIMITS.
      expect(params).toMatch(
        new RegExp(
          `${list}:\\s*(?:[A-Z_]+_LIMIT|resolveDeviceLimit\\(NOMINATION_PAGE_LIMITS\\.${list},)`
        )
      );
    }
  );

  it("seeds the media TOTAL, so the section knows there is more than it rendered", () => {
    expect(source).toContain("guestPageKeys.nominationMediaTotal(");
    expect(source).toContain("Number(sectionData.total_media) || 0");
  });

  // "Show more" pages by MEDIA_LIMIT (voicesPage * MEDIA_LIMIT), starting at page 1,
  // and only page 1 is seeded from the SSR rows.
  it("caps the embedded-media hook at the same first page", () => {
    expect(source).toMatch(/const \[voicesPage, setVoicesPage\] = useState\(1\)/);
    expect(source).toMatch(/limit:\s*voicesPage\s*\*\s*MEDIA_LIMIT/);
    expect(source).toMatch(/fallbackData:\s*voicesPage\s*===\s*1\s*\?\s*initialNominationMedia\s*:\s*undefined/);
  });
});
