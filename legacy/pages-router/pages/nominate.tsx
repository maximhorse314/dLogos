import { useState } from "react";
import Head from "next/head";
import { useRouter } from "next/router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { GetStaticProps } from "next";
import type { ReactElement } from "react";
import { NominateFlow } from "@/prototypes/nominate/components";
import { useSeed } from "@/prototypes/nominate/components/useLiveRails";

/**
 * The nomination flow, as a page.
 *
 * The same flow is also mounted as a modal over every other surface. One
 * component, two shells: `NominateFlow` owns the steps and knows nothing
 * about how it was opened, this route gives it a URL, and the modal gives it
 * an overlay. Anything either mount needs — a pre-seeded side, the analytics
 * surface — is a prop, so the two can never drift into different behaviour.
 *
 * DEEP LINKING is the one thing the page has and the modal does not:
 * `/nominate?speaker=saylor&show=the-joe-rogan-experience-684639a4` opens with
 * either half, both, or neither already landed. An unknown id opens that side
 * empty rather than erroring, so a stale link still works.
 *
 * STILL GUARDED. The flow does not write yet — votes, comments and favourites
 * are session-local (see the migration plan's phase 1). Serving that at a real
 * URL would be a page that looks like it records a vote and does not, so the
 * guard stays until the writes land.
 */
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};

export default function NominatePage() {
  /*
   * The route is bare (`getLayout`), which means _app returns it before the
   * app's providers. The flow writes and reads through TanStack, so the page
   * carries its own client. This goes away when the flow is mounted as a modal
   * inside the app's own tree.
   */
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      <Head>
        <title>Start a nomination | dLogos</title>
        <meta
          name="description"
          content="Pick a speaker and a show, and ask for the conversation you want to hear."
        />
        {/* Guarded and non-writing: nothing here should be indexed yet. */}
        <meta name="robots" content="noindex,nofollow" />
        <meta
          name="viewport"
          content="minimum-scale=1, initial-scale=1, width=device-width, viewport-fit=cover"
        />
        <meta name="theme-color" content="#fbf6f0" />
      </Head>
      <SeededFlow />
    </QueryClientProvider>
  );
}

/**
 * The seed resolution and the flow, INSIDE the provider.
 *
 * This split is load-bearing, not tidiness. useSeed is a TanStack query, and a
 * component cannot consume a context it renders itself — calling it in the page
 * body put it outside its own QueryClientProvider, which threw "No QueryClient
 * set" during prerendering and failed the production build. tsc, jest and
 * eslint all passed; only `next build` executes a page at module scope, which
 * is why it has to be part of the gate.
 */
function SeededFlow() {
  const router = useRouter();

  /*
   * router.query is empty on the first render of a statically-optimized page
   * and fills once the router is ready, so the seed is derived rather than
   * held in state — otherwise the flow mounts un-seeded and a later effect
   * has to reach in and correct it.
   */
  const speakerParam = typeof router.query.speaker === "string" ? router.query.speaker : null;
  const showParam = typeof router.query.show === "string" ? router.query.show : null;
  /*
   * Resolved against live data by exact identifier lookup. A stale id resolves
   * to null and that side opens EMPTY, which is what a fan can recover from.
   */
  const seed = useSeed(speakerParam, showParam);

  // Nothing to render until the router can tell us what was asked for.
  if (!router.isReady) return null;

  return (
    /*
     * Keyed on the seed so arriving at a different pairing remounts the flow
     * rather than leaving a half-finished one pointing at the old pair. Keyed on
     * `key` rather than the handle, because an X-less speaker has no handle and
     * every such seed would otherwise share one key.
     */
    <NominateFlow
      key={`${seed.speaker?.key ?? ""}:${seed.show?.slug ?? ""}`}
      initialSpeaker={seed.speaker}
      initialShow={seed.show}
      surface="nominate_page"
    />
  );
}

/*
 * Bare, like the landing page. The stage is full-viewport and brings its own
 * top bar and progress rail; the app shell would put a second navigation
 * above it and squeeze the two rails.
 */
NominatePage.getLayout = (page: ReactElement) => page;
