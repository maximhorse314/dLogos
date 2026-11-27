import React, { useCallback, useEffect, useMemo, useState } from "react";
import Head from "next/head";
import type { GetStaticProps } from "next";
import { useRouter } from "next/router";
import { toast } from "sonner";
import {
  EpisodesTab,
  FansTab,
  FaqsTab,
  GuestsTab,
  IntegrationsTab,
  OnboardingWizard,
  OverviewTab,
  PageTab,
  SettingsTab,
  STUDIO_TAB_IDS,
  StudioShell,
  studioData,
  TopicsTab,
  useStudio,
} from "@/prototypes/host-studio-4/components";
import {
  buildTailoredStudioData,
  fetchProdStudioPayload,
  parseStudioOverride,
} from "@/prototypes/host-studio-4/components";
import type { StudioData, StudioTabId } from "@/prototypes/host-studio-4/components";

/**
 * Host Studio v4. A fork of `/prototypes/host-studio-3`, which stays
 * untouched for side-by-side comparison; duplication across the four is
 * deliberate (prototype isolation beats DRY here, the debate-2 precedent).
 *
 * v4 takes the glass-and-hairline skin from v3 and rebuilds the Overview
 * around one reading order — what needs you, how the show is doing, what your
 * fans just did — with the setup arc as a rail rather than a section. See the
 * docblock on OverviewTab for what was cut and why.
 *
 * NINE tabs ship. The other six are commented out below rather than
 * deleted, and their components are all still in
 * `prototypes/host-studio-4/components/`, so putting one back is uncommenting
 * two lines (here and in STUDIO_TAB_IDS).
 *
 * `?tab=` deep-links any shipped section; an id that is not shipped falls
 * back to Overview rather than rendering a blank surface. All data is mock
 * (see the provenance block in prototypes/host-studio-4/components/data.ts):
 * nothing is fetched, nothing is written.
 */

const DEFAULT_TAB: StudioTabId = "overview";

function parseTab(raw: string | string[] | undefined): StudioTabId {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (STUDIO_TAB_IDS as string[]).includes(value ?? "") ? (value as StudioTabId) : DEFAULT_TAB;
}

function Studio({
  data,
  tab,
  onTabChange,
  startInOnboarding,
  onOnboardingComplete,
}: {
  data: StudioData;
  tab: StudioTabId;
  onTabChange: (t: StudioTabId) => void;
  startInOnboarding: boolean;
  onOnboardingComplete: () => void;
}) {
  // Called ONCE for the whole studio: every tab reads and writes the same
  // object, so edits survive tab switches. Tabs are deliberately not keyed.
  // useStudio seeds state from `data` at mount, so a tailored dataset must
  // arrive via a REMOUNT (the page keys this component), never a prop change.
  const studio = useStudio(data);

  const [onboarding, setOnboarding] = useState(startInOnboarding);

  const finishOnboarding = useCallback(() => {
    setOnboarding(false);
    onOnboardingComplete();
    toast.success("Welcome to your studio.", {
      description: "Everything you set up is here, and we're a message away.",
    });
  }, [onOnboardingComplete]);

  return (
    <StudioShell
      studio={studio}
      podcast={studio.data.podcast}
      socialLinks={studio.data.socialLinks}
      activeTab={tab}
      onTabChange={onTabChange}
    >
      {tab === "overview" && (
        <OverviewTab
          studio={studio}
          onNavigate={onTabChange}
          onReplayOnboarding={() => setOnboarding(true)}
        />
      )}
      {tab === "guests" && <GuestsTab studio={studio} />}
      {tab === "fans" && <FansTab studio={studio} />}
      {tab === "topics" && <TopicsTab studio={studio} />}
      {tab === "episodes" && <EpisodesTab studio={studio} />}
      {tab === "page" && <PageTab studio={studio} />}
      {tab === "integrations" && <IntegrationsTab studio={studio} />}
      {tab === "settings" && <SettingsTab studio={studio} />}
      {tab === "faqs" && <FaqsTab studio={studio} onNavigate={onTabChange} />}

      {/* Built and working, held back from v4's tab set. Re-adding one means
          uncommenting its line here, its id in STUDIO_TAB_IDS, and its import.
      {tab === "pledges" && <PledgesTab studio={studio} />}
      {tab === "zeitgeist" && <ZeitgeistTab studio={studio} onNavigate={onTabChange} />}
      {tab === "amplify" && <AmplifyTab studio={studio} onNavigate={onTabChange} />}
      {tab === "network" && <NetworkTab studio={studio} />}
      {tab === "notifications" && <NotificationsTab studio={studio} onNavigate={onTabChange} />}
      {tab === "sponsors" && <SponsorsTab studio={studio} />}
      */}

      {onboarding && <OnboardingWizard studio={studio} onFinish={finishOnboarding} />}
    </StudioShell>
  );
}

export default function HostStudioV4PrototypePage() {
  const router = useRouter();
  const tab = parseTab(router.query.tab);

  const startInOnboarding = router.query.onboarding === "1";

  // Sales-motion tailoring: ?slug=<prod-podcast-slug>&hostName=<name> rebuilds
  // the studio (and the onboarding it opens into) around a REAL prod podcast.
  // See prodStudio.ts for what is real vs derived vs demo.
  const { slug: prodSlug, hostName: prodHostName } = parseStudioOverride(router.query);
  const [tailored, setTailored] = useState<{ slug: string; data: StudioData } | null>(null);
  const [tailoring, setTailoring] = useState(false);

  useEffect(() => {
    if (!router.isReady || !prodSlug) return;
    if (tailored?.slug === prodSlug) return;
    let cancelled = false;
    setTailoring(true);
    fetchProdStudioPayload(prodSlug)
      .then((payload) => {
        if (cancelled) return;
        setTailored({ slug: prodSlug, data: buildTailoredStudioData(studioData, payload, prodHostName, new Date()) });
        for (const w of payload.warnings) toast.message(`Partial prod data: ${w}`);
      })
      .catch((e: Error) => {
        if (cancelled) return;
        toast.error(`Couldn't load "${prodSlug}" from dlogos.xyz. Showing the demo studio.`, {
          description: e.message,
        });
      })
      .finally(() => {
        if (!cancelled) setTailoring(false);
      });
    return () => {
      cancelled = true;
    };
    // prodHostName is read at fetch time only; retyping it mid-session is not
    // a live rename, it is a new URL and a fresh load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [router.isReady, prodSlug]);

  // hostName WITHOUT a slug personalizes the greeting on the demo studio —
  // the light-touch link for a prospect whose show has no dLogos page yet.
  // Only podcast.hostName changes; every number stays the labelled demo set.
  const activeData = useMemo(() => {
    if (prodSlug && tailored?.slug === prodSlug) return tailored.data;
    if (!prodSlug && prodHostName) {
      return { ...studioData, podcast: { ...studioData.podcast, hostName: prodHostName } };
    }
    return studioData;
  }, [prodSlug, tailored, prodHostName]);
  const dataKey =
    prodSlug && tailored?.slug === prodSlug ? prodSlug : prodHostName ? `demo:${prodHostName}` : "demo";

  // ONE navigation, not two: dropping ?onboarding and selecting the tab as
  // separate router.replace calls raced in v1, both merging into the same
  // stale router.query.
  const finishOnboarding = useCallback(() => {
    const { onboarding: _drop, ...rest } = router.query;
    void router.replace({ query: { ...rest, tab: "overview" } }, undefined, { shallow: true });
  }, [router]);

  const onTabChange = useCallback(
    (next: StudioTabId) => {
      void router.replace({ query: { ...router.query, tab: next } }, undefined, { shallow: true });
    },
    [router]
  );

  return (
    <>
      <Head>
        <title>Host Studio v4 · prototype | dLogos</title>
        <meta name="robots" content="noindex" />
      </Head>

      <div className="border-b border-gray-200 bg-gray-50/60 px-4 py-2.5 dark:border-white/10 dark:bg-white/[0.02] sm:px-6">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
          {dataKey === "demo"
            ? "Host Studio v4 · prototype · mock data"
            : `Host Studio v4 · prototype · tailored for ${activeData.podcast.shortName ?? activeData.podcast.name} · live dLogos data + illustrative fills`}
        </span>
      </div>

      {/* The tab lives in the URL, so nothing renders until the router has it,
          otherwise the first paint would show Overview and then jump. With a
          ?slug= present the demo studio never paints either: flashing another
          show's studio before the tailored one arrives would undo the whole
          sales point. */}
      {!router.isReady ? (
        <div className="min-h-screen" />
      ) : prodSlug && tailoring ? (
        <div className="flex min-h-screen items-start justify-center pt-32">
          <span className="font-mono text-[11px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
            Preparing the studio for {prodSlug}…
          </span>
        </div>
      ) : (
        <Studio
          key={dataKey}
          data={activeData}
          tab={tab}
          onTabChange={onTabChange}
          startInOnboarding={startInOnboarding}
          onOnboardingComplete={finishOnboarding}
        />
      )}
    </>
  );
}

// Preview-only: `.preview.tsx` alone does NOT keep a page out of the
// production build (see docs/tech-debt.md on the `.preview` route leak),
// this guard does.
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};
