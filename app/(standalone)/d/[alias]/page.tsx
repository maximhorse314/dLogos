import { cache } from "react";
import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { connection } from "next/server";
import { lookupAlias, resolveAlias } from "@/lib/urlAliases/resolveAlias";
import { SHORT_LINK_METADATA } from "../_lib/shortLinkMetadata";

// Allowed to block: a short link is a server redirect: it must resolve the alias before any byte is sent.
export const instant = false;

/**
 * GET /d/<alias> → 307 to the page's canonical URL (admin-minted short links).
 * App Router twin of `pages/d/[alias].tsx`: same lookup, same derived
 * destination (never stored, so it survives a rename), 307 not 308 (an alias is
 * re-pointable), the visitor's query carried through, and a 404 for every
 * miss. No body ever renders.
 *
 * `proxy.ts` answers first, with one read: a hit is its 307 (`private, no-store`), a miss a real
 * 404 (the root layout's static shell streams first, so a `notFound()` here can only send 200).
 * This page runs only when the proxy's read fails or times out: it reads again and redirects, or
 * throws `notFound()`, from `generateMetadata` too, so that 404 still carries the not-found title
 * and `noindex` (docs/routes/flow-pages.md). Its answers carry Next's dynamic `no-store`.
 */

type Props = {
  params: Promise<{ alias: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** One read per request, shared by the metadata and the page. */
const lookupOnce = cache(lookupAlias);

async function targetOf({ params, searchParams }: Props): Promise<string> {
  const [{ alias }, query] = await Promise.all([params, searchParams]);
  // Per request, never in a prerender: a prerender's read is cut off when it ends (and logged as a failed lookup).
  await connection();
  const target = await resolveAlias(alias, query, lookupOnce);
  if (!target) notFound();
  return target;
}

/** A hit is `noindex` (the page only redirects); a miss throws to the 404 and its head. */
export async function generateMetadata(props: Props): Promise<Metadata> {
  await targetOf(props);
  return SHORT_LINK_METADATA;
}

export default async function AliasRedirect(props: Props) {
  redirect(await targetOf(props));
}
