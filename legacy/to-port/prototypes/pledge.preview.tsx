import React, { useCallback, useRef, useState } from "react";
import Head from "next/head";
import type { GetStaticProps } from "next";
import { useRouter } from "next/router";
import { toast } from "sonner";
import {
  ActivityStrip,
  BoostRailCard,
  CaseSection,
  PairingHero,
  PledgeModal,
  POT_STATE_IDS,
  PotBottomBar,
  potData,
  PotRailCard,
  PotSection,
  PotSectionNav,
  RecentSupportersCard,
  TopicsSection,
  UpdatesFeed,
  SupportersSection,
  usePot,
  VoicesSection,
  VoteRailCard,
} from "@/prototypes/pledge/components";
import type { PledgerRole, PotStateId } from "@/prototypes/pledge/components";

/**
 * The Pot — pledge UX prototype, ADDED to the real nomination page's
 * experience rather than beside it. The page mirrors the live guest page
 * (Get {guest} on {show} hero with the glowing pair, activity chiron,
 * sign-form rail, The Case, Topics & Questions, Supporters, Updates) and
 * weaves the pot through it: a gold band after The Case, a rail card under
 * the sign-form, champions as the supporters section, the delivery ledger
 * inside Updates. Everything is client-side mock data.
 *
 * `?state=empty|early|surging|hundredk` switches snapshots so the founding-
 * pledge cold-start and the $100K fantasy state can be compared side by side.
 *
 * Design doc: docs/superpowers/specs/2026-07-29-pledge-pot-prototype-design.md
 */

const DEFAULT_STATE: PotStateId = "surging";

function parseState(raw: string | string[] | undefined): PotStateId {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (POT_STATE_IDS as string[]).includes(value ?? "") ? (value as PotStateId) : DEFAULT_STATE;
}

const STATE_LABEL: Record<PotStateId, string> = {
  empty: "Empty",
  early: "$1.2K",
  surging: "$27K",
  hundredk: "$104K",
};

const ROLES: PledgerRole[] = ["fan", "host", "guest"];

function parseRole(raw: string | string[] | undefined): PledgerRole {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return (ROLES as string[]).includes(value ?? "") ? (value as PledgerRole) : "fan";
}

function PotExperience({ stateId, role }: { stateId: PotStateId; role: PledgerRole }) {
  const data = potData;
  const pot = usePot(data, data.snapshots[stateId]);

  const [votesCount, setVotesCount] = useState(data.pairing.votesCount);
  const [hasVoted, setHasVoted] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const receiptAtOpenRef = useRef(pot.myReceipt);

  const openPledge = useCallback(() => {
    receiptAtOpenRef.current = pot.myReceipt;
    setModalOpen(true);
  }, [pot.myReceipt]);

  const closePledge = useCallback(() => {
    setModalOpen(false);
    if (pot.myReceipt && pot.myReceipt !== receiptAtOpenRef.current) {
      document.getElementById("supporters")?.scrollIntoView({ behavior: "smooth", block: "center" });
      toast.success("You're on the board.");
    }
  }, [pot.myReceipt]);

  // Momentum rule: once pledges cross the Delivered rung ($10K) they lead the
  // rail; before that, votes lead. The number with momentum goes on top.
  const pledgeLeads = pot.totalCents >= 1_000_000;

  const handleVote = useCallback(() => {
    setVotesCount((v) => v + 1);
    setHasVoted(true);
    // The activist arc: the vote's confirmation IS the pledge invitation.
    toast.success(`Vote #${votesCount + 1} counted.`, {
      description: "Now put weight behind it. Pledges are how this actually happens.",
      action: { label: "Add a pledge", onClick: openPledge },
      duration: 6000,
    });
  }, [votesCount, openPledge]);

  return (
    <>
      <PotSectionNav pairingTitle={`Get ${data.pairing.guestName} on ${data.pairing.showName}`} onOpenPledge={openPledge} />

      {/* Contained two-column grid, mirroring the live page's layout:
          content column + 356px sticky right rail. */}
      <div className="mx-auto max-w-[1440px] px-6 pb-16 md:px-10">
        <div className="grid grid-cols-1 gap-6 md:gap-10 lg:grid-cols-[minmax(0,1fr)_356px] lg:gap-16">
          <div className="min-w-0 pb-32 md:pb-0">
            <PairingHero pairing={data.pairing} />
            <ActivityStrip entries={data.activity} />

            {/* Sign-form + pot cards inline on small screens — the rail takes over on lg. */}
            <div className="mt-8 space-y-4 lg:hidden">
              {pledgeLeads ? (
                <>
                  <PotRailCard pot={pot} beneficiary={data.beneficiary} onOpenPledge={openPledge} lead votesCount={votesCount} />
                  <VoteRailCard votesCount={votesCount} hasVoted={hasVoted} onVote={handleVote} />
                </>
              ) : (
                <>
                  <VoteRailCard votesCount={votesCount} hasVoted={hasVoted} onVote={handleVote} />
                  <PotRailCard pot={pot} beneficiary={data.beneficiary} onOpenPledge={openPledge} />
                </>
              )}
            </div>

            <CaseSection
              pairing={data.pairing}
              guestBlurb={data.guestBlurb}
              podcastBlurb={data.podcastBlurb}
              prose={data.caseProse}
            />

            <PotSection
              pot={pot}
              pairing={data.pairing}
              beneficiary={data.beneficiary}
              milestones={data.milestones}
              windowLabel={data.windowLabel}
              onOpenPledge={openPledge}
            />

            <VoicesSection voices={data.voices} />
            <UpdatesFeed updates={pot.updates} />
            <TopicsSection topics={data.topics} />
            <SupportersSection backers={pot.backers} supporters={data.recentSupporters} onOpenPledge={openPledge} />
          </div>

          <aside className="hidden lg:block">
            {/* Scrollable rail, same mechanics as the live page: sticky with a
                viewport-capped height and a hidden scrollbar. */}
            <div
              className="sticky space-y-4 overflow-y-auto pb-6 pt-8 [&::-webkit-scrollbar]:hidden [-ms-overflow-style:none] [scrollbar-width:none]"
              style={{ top: "calc(47px + 1rem)", maxHeight: "calc(100vh - 47px - 1rem)" }}
            >
              {pledgeLeads ? (
                <>
                  <PotRailCard pot={pot} beneficiary={data.beneficiary} onOpenPledge={openPledge} lead votesCount={votesCount} />
                  <VoteRailCard votesCount={votesCount} hasVoted={hasVoted} onVote={handleVote} />
                </>
              ) : (
                <>
                  <VoteRailCard votesCount={votesCount} hasVoted={hasVoted} onVote={handleVote} />
                  <PotRailCard pot={pot} beneficiary={data.beneficiary} onOpenPledge={openPledge} />
                </>
              )}
              <BoostRailCard />
              <RecentSupportersCard supporters={data.recentSupporters} />
            </div>
          </aside>
        </div>
      </div>

      <PledgeModal
        isOpen={modalOpen}
        onClose={closePledge}
        pot={pot}
        pairing={data.pairing}
        beneficiary={data.beneficiary}
        windowLabel={data.windowLabel}
        role={role}
      />

      <PotBottomBar
        pot={pot}
        votesCount={votesCount}
        hasVoted={hasVoted}
        onVote={handleVote}
        onOpenPledge={openPledge}
      />
    </>
  );
}

export default function PledgePrototypePage() {
  const router = useRouter();
  const stateId = parseState(router.query.state);
  const role = parseRole(router.query.as);

  const setStateId = useCallback(
    (next: PotStateId) => {
      void router.replace({ query: { ...router.query, state: next } }, undefined, { shallow: true });
    },
    [router]
  );


  return (
    <>
      <Head>
        <title>Pledges prototype | dLogos</title>
        <meta name="robots" content="noindex" />
      </Head>

      {/* Prototype chrome: state switcher so the cold start and the $100K
          fantasy can be felt side by side. Keyed remount reseeds the pot. */}
      <div className="border-b border-gray-200 bg-gray-50/60 px-4 py-2.5 dark:border-white/10 dark:bg-white/[0.02] sm:px-6">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 md:px-4">
          <span className="font-mono text-[10px] uppercase tracking-[0.2em] text-gray-400 dark:text-gray-500">
            Pledges · prototype · mock data
          </span>
          <div className="flex gap-1" role="tablist" aria-label="Pot state">
              {POT_STATE_IDS.map((id) => (
                <button
                  key={id}
                  type="button"
                  role="tab"
                  aria-selected={id === stateId}
                  onClick={() => setStateId(id)}
                  className={`font-dm-sans rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                    id === stateId
                      ? "bg-dld-violet text-white"
                      : "text-gray-500 hover:bg-gray-200 hover:text-gray-900 dark:hover:bg-white/10 dark:hover:text-white"
                  }`}
                >
                  {STATE_LABEL[id]}
                </button>
              ))}
          </div>
        </div>
      </div>

      {router.isReady ? <PotExperience key={stateId} stateId={stateId} role={role} /> : <div className="min-h-screen" />}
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
