import React, { useCallback, useState } from "react";
import Head from "next/head";
import type { GetStaticProps } from "next";
import { useRouter } from "next/router";
import { toast } from "sonner";
import {
  AmplifyTab,
  EpisodesTab,
  FansTab,
  GuestsTab,
  IntegrationsTab,
  NetworkTab,
  NotificationsTab,
  OnboardingWizard,
  OverviewTab,
  PageTab,
  PledgesTab,
  SettingsTab,
  SponsorsTab,
  STUDIO_TAB_IDS,
  StudioShell,
  studioData,
  TopicsTab,
  useStudio,
  ZeitgeistTab,
} from "@/prototypes/host-studio-3/components";
import type { StudioTabId } from "@/prototypes/host-studio-3/components";

/**
 * Host Studio v3. A fork of `/prototypes/host-studio-3`'s predecessor v2,
 * which stays untouched for side-by-side comparison; duplication across the
 * three is deliberate (prototype isolation beats DRY here, the debate-2
 * precedent).
 *
 * v3 keeps v2's product surface exactly — same fourteen tabs, same sections,
 * same interactions — and wears a new skin taken from the supplied design
 * mock: a gradient canvas under ambient brand arcs, gold as the studio's own
 * accent against the platform's violet, hairline stat grids instead of boxed
 * cards, and an underline tab strip. Tokens live in
 * `prototypes/host-studio-3/hostStudio3.module.css`.
 *
 * Fourteen tabs, five of them shown and the rest folded behind one control in
 * the strip. Grow is gone as a tab and lives on Overview as a widget; Amplify,
 * Network, Notifications, Integrations, Zeitgeist and Settings & FAQs are their
 * own surfaces.
 *
 * `?tab=` deep-links any section. All data is mock (see the provenance block
 * in prototypes/host-studio-3/components/data.ts): nothing is fetched,
 * nothing is written.
 *
 * Spec: docs/superpowers/specs/2026-08-02-host-studio-v2-notes-digest.md
 * Plan: docs/superpowers/plans/2026-08-02-host-studio-v2.md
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
      otherPodcasts={studio.data.otherPodcasts}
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
      {tab === "pledges" && <PledgesTab studio={studio} />}
      {tab === "topics" && <TopicsTab studio={studio} />}
      {tab === "zeitgeist" && <ZeitgeistTab studio={studio} onNavigate={onTabChange} />}
      {tab === "episodes" && <EpisodesTab studio={studio} />}
      {tab === "page" && <PageTab studio={studio} />}
      {tab === "amplify" && <AmplifyTab studio={studio} onNavigate={onTabChange} />}
      {tab === "network" && <NetworkTab studio={studio} />}
      {tab === "notifications" && <NotificationsTab studio={studio} onNavigate={onTabChange} />}
      {tab === "integrations" && <IntegrationsTab studio={studio} />}
      {tab === "sponsors" && <SponsorsTab studio={studio} />}
      {tab === "settings" && <SettingsTab studio={studio} onNavigate={onTabChange} />}

      {onboarding && <OnboardingWizard studio={studio} onFinish={finishOnboarding} />}
    </StudioShell>
  );
}

export default function HostStudioV3PrototypePage() {
  const router = useRouter();
  const tab = parseTab(router.query.tab);

  const startInOnboarding = router.query.onboarding === "1";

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
        <title>Host Studio v3 · prototype | dLogos</title>
        <meta name="robots" content="noindex" />
      </Head>

      <div className="border-b border-gray-200 bg-gray-50/60 px-4 py-2.5 dark:border-white/10 dark:bg-white/[0.02] sm:px-6">
        <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
          Host Studio v3 · prototype · mock data
        </span>
      </div>

      {/* The tab lives in the URL, so nothing renders until the router has it,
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
// production build (see docs/tech-debt.md on the `.preview` route leak),
// this guard does.
export const getStaticProps: GetStaticProps = async () => {
  if (process.env.NEXT_PUBLIC_PREVIEW_ROUTES !== "true") return { notFound: true };
  return { props: {} };
};
