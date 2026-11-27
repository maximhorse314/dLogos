module.exports = {
  plugins: [
    // Tailwind v3's JIT engine (in use since ^3.x — see tailwind.config.js)
    // already only generates classes matched by `content`; a separate
    // PurgeCSS pass would be fully redundant. A commented-out PurgeCSS block
    // lived here — Tailwind v2-era dead config from before the JIT engine
    // existed, removed 2026-09-17 as part of a CSS tree-shaking audit
    // (finding: nothing to fix — see docs/tech-debt.md).
    // Inlines @import before Tailwind runs, so `styles/app.css` can pair a
    // `@config` with global.css's `@tailwind` directives and give the App
    // Router tree its own (much smaller) content set. Next applies this only
    // because a custom postcss.config.js exists; without it Next runs its own
    // pipeline, which already includes postcss-import.
    'postcss-import',
    'tailwindcss',
  ],
};
