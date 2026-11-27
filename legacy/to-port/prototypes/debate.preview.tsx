import React, { useState, useEffect } from "react";
import { useRouter } from "next/router";
import {
  BackASideSection,
  BackersWallSection,
  debateData,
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

export default function DebatePrototypePage() {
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

  useActivityToaster(debateData);

  const handleConfirmStake = (side: Side, _amountUsd: number) => {
    void router.replace({ pathname: router.pathname, query: { staked: side } }, undefined, { shallow: true });
    setCommittedSide(side);
    setShareSide(side);
  };

  return (
    <div className="min-h-screen bg-white text-neutral-900 dark:bg-neutral-950 dark:text-neutral-100">
      <TopBar data={debateData} />
      <main className="mx-auto max-w-6xl">
        <HeroSection data={debateData} />
        <LiveActivityStrip data={debateData} />
        <LivePotSection data={debateData} />
        <section id="back-a-side">
          <BackASideSection
            data={debateData}
            committedSide={committedSide}
            onConfirmStake={handleConfirmStake}
          />
        </section>
        <HowMoneyMovesSection data={debateData} />
        <MotionInDepthSection data={debateData} />
        <PodcastsInConsiderationSection data={debateData} />
        <BackersWallSection data={debateData} />
        <FAQSection />
      </main>
      <PostStakeShareModal
        data={debateData}
        open={shareSide !== null}
        side={shareSide}
        onClose={() => setShareSide(null)}
      />
      <MobileBottomBar
        data={debateData}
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
