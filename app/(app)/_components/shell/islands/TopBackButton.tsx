"use client";

import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { readNavDepth } from "@/app/_shared/sections/sectionNav/islands/navDepth";
import s from "../mobileTabBar.module.css";

/**
 * The phone top bar's back arrow, top left, shown only on a page whose section
 * nav sits at the bottom (a pushed screen) (`mobileTabBar.module.css`). It presses that nav's own back arrow
 * (`BackLink`: history when this tab has an in-app page behind it, else the page's list), so the two
 * never disagree; without one it goes back, or to the feed.
 */
export function TopBackButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      aria-label="Back"
      className={s.topBack}
      onClick={() => {
        const pageBack = document.querySelector<HTMLAnchorElement>("[data-section-nav] [data-back-link]");
        if (pageBack) pageBack.click();
        else if (readNavDepth() > 1) router.back();
        else router.push("/explore");
      }}
    >
      <ArrowLeft size={20} aria-hidden="true" />
    </button>
  );
}
