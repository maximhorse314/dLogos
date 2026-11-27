// Browser-side stub for Node built-ins that leak into client bundles.
//
// posthog-js references `node:child_process`, `node:fs` and `node:path` in its
// browser build behind runtime guards that never execute in a browser. The
// webpack config handles this with `resolve.fallback` + a NormalModuleReplacementPlugin,
// but Turbopack (the Next 16 default bundler) ignores `webpack()` entirely, so it
// needs its own alias — see `turbopack.resolveAlias` in next.config.js.
//
// Without it the App Router client chunking fails with
// "the chunking context (unknown) does not support external modules".
module.exports = {};
