import React, { useCallback, useState } from "react";
import Head from "next/head";
import type { GetStaticProps } from "next";
import { useRouter } from "next/router";
import { toast } from "sonner";
import {
  EpisodesTab,
  FansTab,
  GrowTab,
  GuestsTab,
  OnboardingWizard,
  OverviewTab,
  PageTab,
  PledgesTab,
  SponsorsTab,
  STUDIO_TAB_IDS,
  StudioShell,
  studioData,
  TopicsTab,
  useStudio,
} from "@/prototypes/host-studio/components";
import type { StudioTabId } from "@/prototypes/host-studio/components";

/**
 * Host Studio — the podcaster's side of dLogos, as a frontend-only prototype.
 * Seven tabs over one client-side state machine: Overview, the guest-request
 * pipeline, the fan CRM, pledges & causes, topics as show prep, public-page
 * management with a live preview, and the activation kit.
 *
 * `?tab=` deep-links any section. All data is mock (see the provenance block
 * in prototypes/host-studio/components/data.ts) — nothing is fetched, nothing
 * is written.
 *
 * Plan: docs/superpowers/plans/2026-07-29-host-studio-prototype.md
 */

const DEFAULT_TAB: StudioTabId = "overview";

function parseTab(raw: string | string[] | undefined): StudioTabId {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (STUDIO_TAB_IDS as string[]).includes(value ?? "") ? (value as StudioTabId) : DEFAULT_TAB;
}

function Studio({
  tab,
  onTabChange,
  startInOnboarding,
  onOnboardingComplete,
}: {
  tab: StudioTabId;
  onTabChange: (t: StudioTabId) => void;
  startInOnboarding: boolean;
  onOnboardingComplete: () => void;
}) {
  // Called ONCE for the whole studio: every tab reads and writes the same
  // object, so edits survive tab switches. Tabs are deliberately not keyed.
  const studio = useStudio(studioData);

  // The wizard is a takeover over THIS component, not a separate route, so it
  // drives the same studio state — causes picked during onboarding are already
  // selected in Pledges, and invites already show in Grow.
  const [onboarding, setOnboarding] = useState(startInOnboarding);

  const finishOnboarding = useCallback(() => {
    setOnboarding(false);
    // ONE navigation, not two. Dropping ?onboarding and selecting the tab as
    // separate router.replace calls raced: both merged into the same stale
    // router.query, so the second call resurrected the flag it had just
    // removed and a refresh replayed onboarding.
    onOnboardingComplete();
    toast.success("Welcome to your studio.", {
      description: "Everything you set up is here, and we're a message away.",
    });
  }, [onOnboardingComplete]);

  return (
    <StudioShell
      podcast={studio.data.podcast}
      otherPodcasts={studio.data.otherPodcasts}
      activeTab={tab}
      onTabChange={onTabChange}
    >
      {tab === "overview" && <OverviewTab studio={studio} onNavigate={onTabChange} />}
      {tab === "guests" && <GuestsTab studio={studio} />}
      {tab === "fans" && <FansTab studio={studio} />}
      {tab === "pledges" && <PledgesTab studio={studio} />}
      {tab === "topics" && <TopicsTab studio={studio} />}
      {tab === "episodes" && <EpisodesTab studio={studio} />}
      {tab === "page" && <PageTab studio={studio} />}
      {tab === "sponsors" && <SponsorsTab studio={studio} />}
      {tab === "grow" && (
        <GrowTab studio={studio} onReplayOnboarding={() => setOnboarding(true)} />
      )}

      {onboarding && <OnboardingWizard studio={studio} onFinish={finishOnboarding} />}
    </StudioShell>
  );
}

export default function HostStudioPrototypePage() {
  const router = useRouter();
  const tab = parseTab(router.query.tab);

  const startInOnboarding = router.query.onboarding === "1";

  // Drop the flag once the wizard is done so a refresh (or the browser Back
  // button) doesn't drag the host through onboarding a second time.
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
        <title>Host Studio · prototype | dLogos</title>
        <meta name="robots" content="noindex" />
      </Head>

      <div className="border-b border-gray-200 bg-gray-50/60 px-4 py-2.5 dark:border-white/10 dark:bg-white/[0.02] sm:px-6">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
          Host Studio · prototype · mock data
        </span>
      </div>

      {/* The tab lives in the URL, so nothing renders until the router has it —
          otherwise the first paint would show Overview and then jump. */}
      {router.isReady ? (
        <Studio
          tab={tab}
          onTabChange={onTabChange}
          startInOnboarding={startInOnboarding}
          onOnboardingComplete={finishOnboarding}
        />
      ) : (
        <div className="min-h-screen" />
      )}
    </>
  );
}

// Preview-only: `.preview.tsx` alone does NOT keep a page out of the
// production build (see docs/tech-debt.md on the `.preview` route leak) —
// this guard does.
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};
