"use client";

import dynamic from "next/dynamic";
import s from "../nominate.module.css";
import { InfoIconPulse, PledgeCardFieldsPulse } from "./PledgePending";

/*
 * THE PLEDGE STEP'S LAZY PARTS, EACH ITS OWN CHUNK (`next/dynamic` from a client module: called
 * from a Server Component it does not split, `lazy.tsx`). The form and its press load with the
 * step (`PledgeForm`); these load when they are on screen, each behind a pulse of its own size.
 */

/**
 * Stripe's card form and the terms (a signed-in or verified fan's), behind the card box's pulse.
 * The step's only Stripe code (`<Elements>`, the card fields, Stripe.js): none of it is in the
 * step's shell, so it loads when the card form mounts, not with a prefetch of the shell.
 */
export const PledgeCardForm = dynamic(() => import("./PledgeCardFields").then((m) => m.PledgeCardForm), {
  loading: () => <PledgeCardFieldsPulse />,
});

/**
 * The press's checklist: closed (no height) until a press runs; its closed box while it loads, so a
 * client navigation into the step commits without waiting for the chunk (see `rallyLazy.tsx`).
 */
export const PledgeProgress = dynamic(() => import("./PledgeProgress").then((m) => m.PledgeProgress), {
  loading: () => <div className={s.pledgeProgress} />,
});

/** The confirmed pledge's moment, in its own box until it loads (the press fetches it early: `preloadPledgeCelebration`). */
export const PledgeCelebration = dynamic(() => import("./PledgeCelebration").then((m) => m.PledgeCelebration), {
  ssr: false,
  loading: () => <div className={s.pledged} />,
});

export const preloadPledgeCelebration = () => void import("./PledgeCelebration");

/** The recent-backers line, in the frame's hole (server-rendered). */
export const RecentPledgeLine = dynamic(() => import("./RecentPledgeLine").then((m) => m.RecentPledgeLine));

export const FeeTooltip = dynamic(() => import("./PledgeTooltips").then((m) => m.FeeTooltip), {
  loading: () => <InfoIconPulse size={14} />,
});

export const NameChoiceTooltip = dynamic(() => import("./PledgeTooltips").then((m) => m.NameChoiceTooltip), {
  loading: () => <InfoIconPulse size={15} />,
});
