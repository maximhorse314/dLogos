// `*.preview.tsx` / `*.preview.ts` files (e.g. the in-progress debate prototype
// and its custom Stripe Checkout endpoint) build locally and on Vercel preview
// deployments, but are stripped from the prod build so they don't ship to
// dlogos.xyz until they're ready. To bring a preview page to prod, drop the
// `.preview` extension.
const isVercelProduction = process.env.VERCEL_ENV === "production";

const fs = require("node:fs");
const { PROFILE_CATCH_ALL_PATTERN } = require("./constants/profileCatchAll");
const path = require("node:path");

// The public/ files server code reads from disk at runtime: exactly the files the share-image
// renderer draws with (services/shareCards/draw/render.ts: the Author faces it registers, the voter
// card's headline face, the two card backgrounds, the wordmarks' PNG twins). Only the draw route
// (/api/v2/share-images/draw) renders, so only it is given them (outputFileTracingIncludes); every
// other public/ file is served by the CDN only and left out of every server function.
const RUNTIME_PUBLIC_FILES = [
  "fonts/Author/Author-Regular.woff2",
  "fonts/Author/Author-Medium.woff2",
  "fonts/Author/Author-Semibold.woff2",
  "fonts/Author/Author-Bold.woff2",
  "fonts/Author/Author-Variable.woff2",
  "fonts/ArchivoBlack/ArchivoBlack-Regular.woff2",
  "images/share/nomination_bg_cream_v2.jpg",
  "images/share/voter_seo_bg_v1.jpg",
  "dLogos_full_text_black.png",
  "dLogos_full_text_white.png",
];
const SHARE_DRAW_ROUTE = "/api/v2/share-images/draw";

// Output file tracing copies every public/ file a dynamic path could reach into every server
// function (a renderer joins process.cwd()/public with a runtime path). This lists the rest of
// public/ as compactly as possible: a whole folder when nothing in it is read at runtime.
function publicFilesNotReadAtRuntime() {
  const kept = (rel) => RUNTIME_PUBLIC_FILES.some((k) => rel === k || rel.startsWith(`${k}/`));
  const holdsKept = (rel) => RUNTIME_PUBLIC_FILES.some((k) => k.startsWith(`${rel}/`));
  const out = [];
  const walk = (rel) => {
    for (const entry of fs.readdirSync(path.join(__dirname, "public", rel), { withFileTypes: true })) {
      const child = rel ? `${rel}/${entry.name}` : entry.name;
      if (kept(child)) continue;
      if (entry.isDirectory() && holdsKept(child)) walk(child);
      else out.push(`public/${child}${entry.isDirectory() ? "/**" : ""}`);
    }
  };
  walk("");
  return out;
}

const isDemoBuild = process.env.DEMO_MODE === "1" || process.env.NEXT_PUBLIC_DEMO_MODE === "1";
const pageExtensions = isVercelProduction
  ? ["tsx", "ts", "jsx", "js"]
  : ["tsx", "ts", "jsx", "js", "preview.tsx", "preview.ts"];

module.exports = {
  // Lets a second dev server run against this same checkout without fighting
  // the first one over `.next` (two `next dev` processes sharing a build dir
  // serve each other stale routes). Unset — every build and every deploy —
  // this is exactly the default.
  distDir: process.env.NEXT_DIST_DIR || ".next",
  pageExtensions,
  env: {
    // Mirrors the `pageExtensions` decision above so the client can tell whether
    // `*.preview` routes exist in this build. Shared chrome that links to a
    // prototype (e.g. the sidebar's Match entry) keys off this rather than
    // guessing from the hostname — one constant decides both that the page is
    // built and that anything links to it.
    NEXT_PUBLIC_PREVIEW_ROUTES: String(!isVercelProduction),
    // The preview site wall (app_configs.password_protection_enabled) exists only in non-production
    // builds: the root layout mounts `SiteWall` when this is "true", so production compiles it out.
    NEXT_PUBLIC_SITE_WALL: String(!isVercelProduction),
  },
  images: {
    // Podcast artwork/avatars come from an unbounded set of hosting CDNs (2.8M+
    // podcasts) — maintaining a per-host allowlist here means every podcast on an
    // un-listed host either 400s or falls back to a raw, unresized <img> (see the
    // git history on this file before this change). `w`/`q` stay hard-bounded by
    // deviceSizes/imageSizes/qualities below regardless of source host, and the
    // Vercel Firewall rate limit (see deploy.md) bounds request volume — so
    // opening the host match doesn't reopen the "unbounded bytes" problem this
    // change fixes. `protocol: 'https'` still blocks scheme tricks (e.g. a
    // podcast image_url pointing at a plain-http internal address).
    remotePatterns: [
      {
        protocol: 'https',
        hostname: '**',
      },
    ],
    // Hard allowlist enforced by Next's image optimizer (image-optimizer.js
    // validateParams) — a request for any other `w` or `q` is rejected with 400
    // before any upstream fetch. Trimmed from Next's defaults to the sizes this
    // app actually renders (avatars/thumbnails through hero art), so a crafted
    // `w=3840` on a 40px avatar can't force-decode a huge source image.
    deviceSizes: [384, 480, 640, 750, 828, 1080, 1200, 1920],
    // 384 is a device size already; listed twice it doubled an srcset entry.
    imageSizes: [16, 32, 48, 64, 96, 128, 160, 192, 256],
    qualities: [50, 60, 75],
    formats: ['image/avif', 'image/webp'],
    minimumCacheTTL: 2592000, // 30 days
    // Next 16 rejects local image srcs that carry a query string unless listed
    // here: no local path takes one. External images are https sources
    // (remotePatterns above); there is no image proxy (lib/images/renderable.ts
    // unwraps an old stored /api…/image-proxy?url= value before it gets here).
    localPatterns: [
      { pathname: '/**', search: '' },
    ],
  },
  experimental: {
    // Was `[]` before this line — turned out to be a red herring on inspection.
    // Next MERGES whatever's here with its own hardcoded default list via a
    // Set union (`node_modules/next/dist/server/config.js`), it never lets you
    // subtract from the defaults — so `[]` was never actually disabling
    // anything; `lucide-react` (one of Next's defaults) was always being
    // optimized regardless of this key. Removed the confusing no-op override;
    // Next's real default list is documented at
    // https://nextjs.org/docs/app/api-reference/config/next-config-js/optimizePackageImports
    // and does NOT include any `@radix-ui/*` package.
    //
    // Tried adding `@radix-ui/react-icons` by hand (it's the one icon-BARREL
    // package here — hundreds of named exports, a component uses a handful —
    // same shape as lucide-react, which the transform does help). Verified
    // with a before/after bundle-analyzer pass on 2026-09-17: zero effect,
    // 34.0 KB parsed either way. Root cause: unlike lucide-react (one file per
    // icon under `dist/esm/icons/*.js`), `@radix-ui/react-icons` ships every
    // icon inlined in ONE bundled file (`dist/react-icons.esm.js`) — there's no
    // per-icon module for the transform to redirect imports to, so it's a
    // structural no-op for this package specifically. Not worth carrying as
    // dead config; left removed rather than re-added.
    // Back/forward returns to the exact spot you left, instantly.
    //
    // Without this the Pages Router resets to the top on every transition,
    // including popstate: opening a nomination from a card two thirds down the
    // home page and pressing back dropped you at the masthead. The browser's
    // own "auto" restoration cannot cover it either, because a client-side
    // transition restores before the new page's DOM has its height.
    //
    // Next stores the position per history entry and applies it directly, so it
    // jumps rather than animates — nothing in the app sets `scroll-behavior:
    // smooth` (verified repo-wide), so there is no easing to suppress.
    //
    // Scope worth knowing: this tracks the WINDOW scroller. Signed-out pages
    // (the landing included) scroll the document, so they are covered. Signed-in
    // routes scroll AppShell's inner `#app-scroll-container`, which no
    // browser-level restoration can reach — that needs its own fix.
    scrollRestoration: true,
    // Unmatched URLs render `app/global-not-found.tsx` (the shell around the 404) as a route of
    // its own, so the root `not-found.tsx`, serialized into every page, stays light (page.md §12).
    globalNotFound: true,
    // How long the router reuses a page it has already shown when a link leads back to it
    // (docs/playbooks/caching.md §7, §11 "Browser caching"). `dynamic` covers the per-request parts
    // (live counts, viewer holes): 5 min (the engineer's decision, 2026-10-21), so other people's
    // changes show within 5 min on in-app navigation; the fan's own write clears it at once
    // (refreshPage, a cookie set in a Server Action). `static` is Next's default, stated so the
    // pair reads as one setting.
    staleTimes: { dynamic: 300, static: 300 },
    // Off (on by default with cacheComponents): it rendered every dynamic response a second time
    // and inlined that prerender for the router's cache, a third of a resumed page's document,
    // for no navigation we could measure (docs/tech-debt.md, "Next's cached navigations are off").
    // Prefetching (partialPrefetching, the App Shells), Back/Forward and staleTimes are unaffected.
    cachedNavigations: false,
  },
  // Share images are drawn on the server with @napi-rs/canvas, a native Node addon: required at
  // runtime, never bundled, and imported only by the draw route's graph, so it is traced into that
  // one function (checked in the build's .nft.json).
  serverExternalPackages: ["@napi-rs/canvas", "@electric-sql/pglite"],
  // The renderer's files, named exactly (a dynamic read alone would not say which), for the draw route.
  outputFileTracingIncludes: { [SHARE_DRAW_ROUTE]: RUNTIME_PUBLIC_FILES.map((f) => `public/${f}`) },
  // Keeps server functions small: Vercel's limit is 250 MB each, and the deploy step uploads
  // every function. Without this, public/ (~175 MB) rode along in each one. PGlite (21 MB) runs
  // demo mode only (db/demo.ts), so a normal build leaves it out too.
  outputFileTracingExcludes: {
    "/*": [
      ...publicFilesNotReadAtRuntime(),
      ...(isDemoBuild ? [] : ["**/node_modules/@electric-sql/pglite*", "**/node_modules/@electric-sql/pglite*/**"]),
    ],
  },
  // Cache Components + Partial Prerendering; tiers and profiles: docs/playbooks/caching.md §2.
  // `stale` is the browser router's reuse time per read (caching.md §11): 1 h for deploy-built pages.
  cacheComponents: true,
  partialPrefetching: true,
  cacheLife: {
    entity: { stale: 300, revalidate: 300, expire: 86400 },
    content: { stale: 300, revalidate: 300, expire: 86400 },
    daily: { stale: 300, revalidate: 86400, expire: 604800 },
    deploy: { stale: 3600, revalidate: 2592000, expire: 31536000 },
  },
  // Stable top-level key on Next 16 (was `experimental.reactCompiler` on 15).
  reactCompiler: process.env.RC_OFF !== "1",
  // App Router pages stream to every user agent (a dynamic route streams to
  // bots too); this list only decides who gets BLOCKING metadata — the <head>
  // complete in the first bytes instead of streamed in after. Next's default
  // list (Bingbot, Twitterbot, Slackbot, the non-rendering Google crawlers, …)
  // plus the AI crawlers, which don't run JS either and are the AEO audience.
  // Googlebot renders JS and keeps streaming metadata, per Next's default.
  htmlLimitedBots: new RegExp(
    [
      require("next/dist/shared/lib/router/utils/html-bots").HTML_LIMITED_BOT_UA_RE.source,
      "GPTBot|OAI-SearchBot|ChatGPT-User|ClaudeBot|Claude-User|Claude-SearchBot|anthropic-ai",
      "PerplexityBot|Perplexity-User|CCBot|Amazonbot|meta-externalagent|Bytespider|cohere-ai|YouBot|DuckAssistBot|MistralAI-User",
    ].join("|"),
    "i",
  ),
  // Improve how Next.js renders static HTML for crawlers
  poweredByHeader: false,
  // Optimize for better crawler compatibility
  compress: true,
  // Set longer timeout for getStaticProps to ensure metadata is fully generated
  staticPageGenerationTimeout: 120,
  // Turbopack is the only bundler this app builds with (the Next 16 default);
  // there is deliberately no `webpack()` block, which Turbopack would ignore.
  //
  // posthog-js references these Node builtins from its BROWSER bundle, behind
  // guards that never run client-side, so they have to resolve to something.
  // An empty module is what webpack's `resolve.fallback: {fs: false}` used to do.
  turbopack: {
    resolveAlias: {
      "node:child_process": { browser: "./lib/stubs/empty-module.js" },
      "node:fs": { browser: "./lib/stubs/empty-module.js" },
      "node:path": { browser: "./lib/stubs/empty-module.js" },
      child_process: { browser: "./lib/stubs/empty-module.js" },
      fs: { browser: "./lib/stubs/empty-module.js" },
    },
  },
  // Transpile required packages
  transpilePackages: ['react-tweet'],
  // Add redirects
  async redirects() {
    return [
      // Redirect from old domain to new domain
      {
        source: '/:path*',
        has: [
          {
            type: 'host',
            value: 'app.dlogos.xyz',
          },
        ],
        destination: 'https://dlogos.xyz/:path*',
        permanent: true,
      },
      // Retired Pages routes whose URLs are still around (links, bookmarks, the
      // static sitemap until recently). Their Pages files are kept in legacy/pages-router/.
      { source: '/for-fans', destination: '/', permanent: true },
      { source: '/about', destination: '/about-us', permanent: true },
      // For podcasters was renamed For hosts (2026-10-20): the page moved, its old links still land.
      { source: '/podcasters', destination: '/for-hosts', permanent: true },
      { source: '/podcasts/ask', destination: '/nominate', permanent: false },
      { source: '/podcasts/rally', destination: '/nominate', permanent: false },
      { source: '/podcasts/nominate', destination: '/nominate', permanent: false },
      // The retired nomination sub-pages: the flow's steps and the page's sections replaced them.
      { source: '/podcasts/:slug/guests/:handle/:sub(comment|share|next-step)', destination: '/podcasts/:slug/guests/:handle', permanent: false },
      { source: '/podcasts/:slug/guests/:handle/voices', destination: '/podcasts/:slug/guests/:handle?f=voices', permanent: false },
      // The retired Host Dashboard: its jobs are in the Admin Hub.
      { source: '/podcasts/:slug/admin', destination: '/podcasts/:slug?hub=overview', permanent: false },
      // Nomination emails sent before migration 20260625120000 link to the retired verify page.
      { source: '/auth/verify', destination: '/', permanent: false },
      // Vanity link: Saylor on The Joe Rogan Experience
      {
        source: '/saylor-jre',
        destination: '/podcasts/the-joe-rogan-experience-684639a4/guests/saylor',
        permanent: false,
      },
    ];
  },
  // Add rewrites for profile URLs
  async rewrites() {
    return [
      {
        source: "/saylor-game",
        destination: "/saylor-game.html",
      },
      {
        source: "/pitch",
        destination: "/pitch.pdf",
      },
      // The vision page is a standalone bundle (public/vision.html), built from
      // docs/pitch/vision-v2-source. Listed before the username catch-all below.
      {
        source: "/vision",
        destination: "/vision.html",
      },
      {
        source: "/one-pager",
        destination: "/one-pager.pdf",
      },
      {
        source: "/sitemap.xml",
        destination: "/api/sitemap.xml",
      },
      {
        source: "/sitemap-static.xml",
        destination: "/api/sitemap-static.xml",
      },
      {
        source: "/sitemap-podcasts.xml",
        destination: "/api/sitemap-podcasts.xml",
      },
      {
        source: "/sitemap-guests.xml",
        destination: "/api/sitemap-guests.xml",
      },
      {
        source: "/sitemap-speakers.xml",
        destination: "/api/sitemap-speakers.xml",
      },
      {
        source: "/sitemap-blog.xml",
        destination: "/api/sitemap-blog.xml",
      },
      {
        source: "/sitemap-episodes.xml",
        destination: "/api/sitemap-episodes.xml",
      },
      // Every unmatched top-level path is a profile address (constants/profileCatchAll.js lists
      // the routes it must not swallow).
      {
        source: `/:username(${PROFILE_CATCH_ALL_PATTERN})`,
        destination: '/profiles/:username',
      },
    ];
  },
  // Add custom headers for better crawler compatibility
  async headers() {
    return [
      // PETITIONS HIDDEN - COMMENTED OUT
      // {
      //   source: '/petitions/:slug',
      //   headers: [
      //     {
      //       key: 'Cache-Control',
      //       value: 'public, max-age=60, stale-while-revalidate=300',
      //     },
      //     {
      //       key: 'X-Robots-Tag',
      //       value: 'index, follow, max-image-preview:large',
      //     },
      //   ],
      // },
      // Auth-gated investor pitch deck (see the gate in proxy.ts). These
      // paths must NEVER be cached at the CDN: the response varies by the
      // site-access cookie, so a publicly cached middleware redirect-to-login
      // gets served to authenticated users (bounce loop), and a publicly
      // cached PDF gets served to unauthenticated ones. Also keep the deck out
      // of the search index. Note: the single-segment `/:username` rule below
      // would otherwise match `/pitch` and apply a public cache header.
      {
        source: '/pitch',
        headers: [
          {
            key: 'Cache-Control',
            value: 'private, no-store, must-revalidate',
          },
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      {
        source: '/pitch.pdf',
        headers: [
          {
            key: 'Cache-Control',
            value: 'private, no-store, must-revalidate',
          },
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      // Vision page. Password-gated in middleware exactly like /pitch above, so the
      // same rule applies: the response varies by the site-access cookie and must
      // never be cached at the CDN or shared. It also stays out of the search index.
      ...['/vision', '/vision.html'].map((source) => ({
        source,
        headers: [
          {
            key: 'Cache-Control',
            value: 'private, no-store, must-revalidate',
          },
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      })),
      // Admin short links. A 307 leaves the SOURCE url indexable, so without
      // this every /d/<alias> becomes a second indexable URL competing with the
      // canonical page it points at. The page catch-all below would otherwise
      // stamp `index, follow` on it — same interaction the /pitch entries above
      // exist for. The page (app/(standalone)/d/[alias]) is dynamic, so Next sends its
      // own no-store Cache-Control; only the robots tag is needed here.
      {
        source: '/d/:alias',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
      // The prototypes (app/(app)/prototypes; the Pages ones wait in legacy/to-port): never indexed.
      {
        source: '/prototypes/:path*',
        headers: [
          {
            key: 'X-Robots-Tag',
            value: 'noindex, nofollow',
          },
        ],
      },
    ];
  },
};


/**
 * Bundle analyzer — off unless you ask for it: `npm run analyze`, or
 * `ANALYZE=true npm run build`.
 *
 * Wrapped LAST so it sees the final config.
 * It writes `.next/analyze/{client,nodejs,edge}.html`; nothing about a normal
 * `next build` changes when the env var is absent.
 *
 * Added because `chunks/8055` costs 1,111ms of script EVALUATION for 379 KB raw
 * and owns the longest of the nomination page's 16 long tasks, and grepping a
 * minified bundle could not say what is in it. Kept in step with `next`.
 */
// `npm_lifecycle_event` is the npm script's own name, so `"analyze": "next
// build"` enables this on every platform without a `cross-env` dependency —
// `ANALYZE=true next build` in a package script would not run under cmd.exe.
const withBundleAnalyzer = require("@next/bundle-analyzer")({
  enabled: process.env.ANALYZE === "true" || process.env.npm_lifecycle_event === "analyze",
});

module.exports = withBundleAnalyzer(module.exports);
