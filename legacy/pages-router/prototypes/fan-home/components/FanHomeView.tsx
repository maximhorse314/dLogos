"use client";

import React, { useState } from "react";
import { useRouter } from "next/router";
import { useAuthState } from "@/hooks/useAuthState";
/**
 * The page wears the DELPHI register — /explore's stylesheet, imported the way
 * components/browse-delphi does. That is the d11 ruling: host-studio-4's skin
 * survives on Host Studio and nowhere else, and everything a fan sees speaks
 * the landing/explore language. Sharing the file (rather than forking it) means
 * a change to the register moves this page too, which is the point.
 *
 * Shapes /explore does not carry — the identity band, panels, checklist dots,
 * the table — live in fanHome.module.css, which only ever reads delphi tokens.
 */
import s from "@/components/explore-delphi/explore.module.css";
import x from "@/app/(app)/home/_components/dashboard/fanHome.module.css";
/** The site footer carries its own tokens. AppLayout suppresses its own
 *  footer for this route, same as /explore. */
import { SiteFooter } from "@/components/footer/SiteFooter";
import { Masthead } from "./Masthead";
import { NextActions } from "./NextActions";
import { CampaignBoard } from "./CampaignBoard";
import { EmptyState } from "./EmptyState";
import { EpisodesShelf } from "./EpisodesShelf";
import { SuggestionsBand } from "./SuggestionsBand";
import { UpdatesPanel } from "./UpdatesPanel";
import { usePledgingUiEnabled } from "@/lib/pledging/pledgingUi";
import { useFanHomeData } from "./useFanHomeData";
import { buildNextActions } from "./fanLogic";

export function FanHomeView() {
  const { query, isReady } = useRouter();
  const data = useFanHomeData();

  // ?state=empty previews the zero-state (the t51 ?state= convention).
  const { userSignedIn } = useAuthState();
  const forcedEmpty = isReady && query.state === "empty";
  // A signed-in fan with nothing backed gets the ONBOARDING state, never the
  // sample. `data.isDemo` is true both when signed out (the demo route doing
  // its job) and when signed in with no real campaigns — only the second is a
  // real person looking at their own empty home, and showing them someone
  // else's campaigns there is the wrong first experience now that this is "/".
  const signedInWithNothingBacked = userSignedIn && data.isDemo;
  const empty =
    forcedEmpty ||
    (!data.isLoading && (data.campaigns.length === 0 || signedInWithNothingBacked));

  /*
   * ONE READ of the pledging gate for the whole page, drilled down from here.
   * It decides how long the checklist ladder is (five rungs on production, six
   * where a pledge control actually exists), so a card must never answer it for
   * itself: fifty cards calling the hook is fifty subscriptions, and a ladder
   * that disagrees with the band's is how "3 of 6 done" shipped beside a CTA
   * linking to a `#pledge` section the page does not render.
   */
  const pledgingUi = usePledgingUiEnabled();

  // Dismissals live HERE so the band's rows and the masthead tagline count
  // are the same filtered list — one source, they cannot disagree.
  const [dismissed, setDismissed] = useState<string[]>([]);
  const allActions = buildNextActions(data.campaigns, data.episodes, pledgingUi);
  const actionRows = allActions.filter((r) => !dismissed.includes(r.id));
  const dismissedRows = allActions.filter((r) => dismissed.includes(r.id));

  return (
    <div className={s.root}>
      <Masthead
        variant={data.isLoading ? "loading" : empty ? "empty" : "full"}
        firstName={data.firstName}
        campaigns={data.campaigns}
        questionsFiled={data.questionsFiled}
        nextActionsCount={actionRows.length}
        pledgedCents={data.pledgedCents ?? null}
      />

      <div className={x.page}>
        {/* Said plainly rather than styled to look real: a fan must never take
            the sample set for their own account. */}
        {data.isDemo && !userSignedIn && !data.isLoading && (
          <p className={x.micro} data-demo-note>
            Sample dashboard. Sign in and back a nomination to see your own.
          </p>
        )}

        {data.isLoading ? null : empty ? (
          <>
            <EmptyState />
            <SuggestionsBand
              suggestions={data.suggestions}
              activity={data.cardActivity}
              activityAsOf={data.cardActivityAsOf}
            />
          </>
        ) : (
          <>
            {/* UpdatesPanel renders nothing when the fan's campaigns have no
                recent activity, and a two-column grid still reserves its track
                — which left Next actions squeezed into the left half beside a
                slab of empty paper. With nothing to pair it with, the panel
                takes the full width instead. */}
            <div className={data.updates.length > 0 ? x.split : undefined}>
              <NextActions
                rows={actionRows}
                dismissed={dismissedRows}
                onDismiss={(id) => setDismissed((d) => [...d, id])}
                onRestore={(id) => setDismissed((d) => d.filter((v) => v !== id))}
              />
              {data.updates.length > 0 && (
                <UpdatesPanel updates={data.updates} campaigns={data.campaigns} />
              )}
            </div>
            <CampaignBoard
              campaigns={data.campaigns}
              pledgingUi={pledgingUi}
              activity={data.cardActivity}
              activityAsOf={data.cardActivityAsOf}
            />
            <EpisodesShelf episodes={data.episodes} delivered={data.delivered} />
            <SuggestionsBand
              suggestions={data.suggestions}
              activity={data.cardActivity}
              activityAsOf={data.cardActivityAsOf}
            />
          </>
        )}
      </div>

      <SiteFooter />
    </div>
  );
}
