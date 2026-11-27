import React, { useState, useEffect } from "react";
import { useRouter } from "next/router";
import {
  BackASideSection,
  BackersWallSection,
  debateDataSaylor,
  FAQSection,
  HeroSection,
  HowMoneyMovesSection,
  LiveActivityStrip,
  LivePotSection,
  MobileBottomBar,
  MotionInDepthSection,
  PodcastsInConsiderationSection,
  PostStakeShareModal,
  TopBar,
  useActivityToaster,
} from "@/prototypes/debate/components";
import type { Side } from "@/prototypes/debate/components";

/**
 * Second debate prototype — same sections as `/prototypes/debate` but
 * driven by `debateDataSaylor` (Michael Saylor vs Peter Schiff). Lets us
 * compare the two motions side-by-side without disturbing the original
 * LeCun/Amodei dataset.
 */
export default function DebateTwoPrototypePage() {
  const router = useRouter();
  const [committedSide, setCommittedSide] = useState<Side | null>(null);
  const [shareSide, setShareSide] = useState<Side | null>(null);

  useEffect(() => {
    const staked = router.query.staked;
    if (staked === "A" || staked === "B") {
      setCommittedSide(staked);
      setShareSide(staked);
    }
  }, [router.query.staked]);

  useActivityToaster(debateDataSaylor);

  const handleConfirmStake = (side: Side, _amountUsd: number) => {
    void router.replace({ pathname: router.pathname, query: { staked: side } }, undefined, { shallow: true });
    setCommittedSide(side);
    setShareSide(side);
  };

  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <TopBar data={debateDataSaylor} />
      <main className="mx-auto max-w-6xl">
        <HeroSection data={debateDataSaylor} />
        <LiveActivityStrip data={debateDataSaylor} />
        <LivePotSection data={debateDataSaylor} />
        <section id="back-a-side">
          <BackASideSection
            data={debateDataSaylor}
            committedSide={committedSide}
            onConfirmStake={handleConfirmStake}
          />
        </section>
        <HowMoneyMovesSection data={debateDataSaylor} />
        <MotionInDepthSection data={debateDataSaylor} />
        <PodcastsInConsiderationSection data={debateDataSaylor} />
        <BackersWallSection data={debateDataSaylor} />
        <FAQSection />
      </main>
      <PostStakeShareModal
        data={debateDataSaylor}
        open={shareSide !== null}
        side={shareSide}
        onClose={() => setShareSide(null)}
      />
      <MobileBottomBar
        data={debateDataSaylor}
        committedSide={committedSide}
        onPickSide={() => {
          const el = document.getElementById("back-a-side");
          el?.scrollIntoView({ behavior: "smooth", block: "start" });
        }}
        onOpenShare={() => setShareSide(committedSide)}
      />
    </div>
  );
}
