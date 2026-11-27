/**
 * Fan home "Launchpad" prototype.
 *
 * The fan's home is a launchpad back into the campaigns they back: each
 * nomination carries its engagement checklist (voted / commented / topic /
 * shared / boosted) and the next unfinished step is the card's action.
 * Design: docs/superpowers/specs/2026-08-05-fan-home-launchpad-design.md.
 *
 * This route's 2025 predecessor WAS the signed-in "/" from 2025-11-20 to
 * 2026-03-03 (removed by d36b178ac); this rebuild is the candidate to take
 * that slot back. Visuals: host-studio-4's design system, campaign cards on
 * the delphi-landing nomination-card anatomy. Data: seeded demo over real
 * prod entities — see prototypes/fan-home/components/data.ts.
 */
import Head from "next/head";
import { FanHomeView } from "@/prototypes/fan-home/components";

export default function FanHomeDashboardPage() {
  return (
    <>
      <Head>
        <title>Your dashboard | dLogos</title>
        <meta name="robots" content="noindex, nofollow" />
      </Head>
      <FanHomeView />
    </>
  );
}
