// The flows we profile. The headline one is home -> "See Nomination" click.
// The richest demo nomination page (12 votes, topics, media, activity feed) is
// Carmack/JRE -- the demo verify scripts use the same URL. Same [xHandle]/index.tsx
// component the click lands on, so findings transfer to any nomination page.

// The richest DEMO nomination page. Override with NOM_URL env when profiling a live
// server (e.g. prod) where this fixture slug doesn't exist.
// Git-Bash on Windows mangles a leading-slash env value into a drive path
// (/podcasts/... -> C:/Program Files/Git/podcasts/...); recover the real path.
const _nomRaw = process.env.NOM_URL || "/podcasts/the-joe-rogan-experience/guests/john-carmack-d3a001";
const _nomMatch = _nomRaw.match(/\/podcasts\/.*/);
const NOM_URL = _nomMatch ? _nomMatch[0] : _nomRaw;

export function getScenarios(opts) {
  const idleMs = opts.idleMs ?? 90000;

  return [
    {
      name: "home-to-nomination",
      description:
        'The reported pain: land on home, click the "View nomination" CTA, wait for the ' +
        "nomination page to become interactive. Measures the client-side nav + mount cost.",
      url: "/",
      preSettleMs: 3000,
      async action(page) {
        const link = page.locator('a[href*="/guests/"]').first();
        await link.waitFor({ state: "visible", timeout: 10000 });
        const href = await link.getAttribute("href");
        await link.scrollIntoViewIfNeeded().catch(() => {});
        const t = Date.now();
        await link.click();
        // Real time-to-content: wait for the nomination page's own h1 ("Get X on Y"),
        // not networkidle (the page polls, so networkidle never fires and dominated the
        // old number). This is the time the user actually waits to see the page.
        let clickToContentMs = null;
        try {
          await page.waitForFunction(
            () => {
              const h = document.querySelector("h1");
              return h && /^Get .+ on .+/i.test((h.textContent || "").trim());
            },
            { timeout: 20000 },
          );
          clickToContentMs = Date.now() - t;
        } catch {}
        // Keep measuring ~4s of post-mount churn (mount fetches, activity feed + rAF startup).
        await page.waitForTimeout(4000);
        return { navigatedTo: href, clickToContentMs };
      },
    },

    {
      name: "nomination-cold-load",
      description:
        "Full document load of the nomination page from blank: SSR HTML parse + React " +
        "hydration + every mount-time fetch. Isolates first-paint cost from the click flow.",
      url: null, // start blank; the goto below is the measured navigation
      async action(page) {
        const t = Date.now();
        await page.goto(opts.baseUrl + NOM_URL, { waitUntil: "domcontentloaded", timeout: 60000 });
        await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
        await page.waitForTimeout(3500);
        return { navigatedTo: NOM_URL, loadToSettleMs: Date.now() - t };
      },
    },

    {
      name: "nomination-idle",
      description:
        "Nomination page sitting idle (no user input). Surfaces background CPU burn " +
        "(requestAnimationFrame loops, polling) and heap growth / memory leaks.",
      url: NOM_URL,
      preSettleMs: 3000,
      async action(page) {
        await page.waitForTimeout(idleMs);
        return { idleMs };
      },
    },

    {
      name: "nomination-scroll",
      description: "Scrolling the nomination page top to bottom. Surfaces scroll-handler jank and layout thrash.",
      url: NOM_URL,
      preSettleMs: 3000,
      async action(page) {
        await page.mouse.move(720, 450); // must position before wheel or it won't scroll
        for (let i = 0; i < 16; i++) {
          await page.mouse.wheel(0, 700);
          await page.waitForTimeout(220);
        }
        return { scrolls: 16 };
      },
    },
  ];
}
