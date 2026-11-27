/**
 * Tailwind config for the App Router tree ONLY.
 *
 * Identical to `tailwind.config.js` except for `content`, which is the set of
 * files the app tree can actually reach (see `scripts/app-tailwind-content.js`
 * for the measurement and the safety argument). Selected by `@config` at the
 * top of `styles/app.css`; every Pages route still builds from the base config.
 *
 * Do not fork the theme here — extend `tailwind.config.js` and both trees get it.
 *
 * Plain `node -e "require('./tailwind.app.config.js')"` will fail: the base
 * config's first line requires a `.ts` file, which bare Node cannot load.
 * Tailwind and Next load configs through jiti, which can. To check this file,
 * run it through the real loader:
 *   npx tailwindcss -c tailwind.app.config.js -i styles/global.css -o /tmp/x.css
 */
const base = require("./tailwind.config.js");
const { appContent, SAFELIST } = require("./scripts/app-tailwind-content.js");

const content = appContent();

// Both failure modes here are SILENT — a broken resolver yields a tiny content
// set and a near-empty stylesheet, and the app tree renders unstyled with no
// error. The closure is ~546 files; anything under 200 means the walk broke,
// so fail the build instead of shipping that.
if (content.length < 200) {
  throw new Error(
    `tailwind.app.config.js: import closure returned only ${content.length} files (expected ~546). ` +
      "scripts/app-tailwind-content.js is not resolving imports — fix it rather than widening the glob.",
  );
}

module.exports = {
  ...base,
  content,
  ...(SAFELIST.length ? { safelist: SAFELIST } : {}),
};
