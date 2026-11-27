import type { Metadata } from "next";

/**
 * The head of a `/d/<name>` short link that resolves. It only redirects, but a browser gets it as
 * 200 with the redirect in the stream (docs/routes/flow-pages.md), so without this it inherits the
 * root layout's `index, follow`. A miss carries the site 404's head instead.
 */
export const SHORT_LINK_METADATA: Metadata = { robots: { index: false, follow: false } };
